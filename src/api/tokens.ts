import { env } from '../config/env.ts';
import type { Account } from '../config/roles.ts';
import type { Schemas } from './types.ts';

type Area = 'admin' | 'issue' | 'organization' | 'repository' | 'user';
export type TokenScope = `${'read' | 'write'}:${Area}` | 'public-only';
type PasswordAccount = Pick<Account, 'username' | 'password'>;

/**
 * Gitea accepts only a password here, a token cannot manage tokens. The call uses plain fetch and not
 * GiteaClient: Playwright records its own requests in the trace, and the trace is a CI artifact.
 */
async function withPassword(
  account: PasswordAccount,
  path: string,
  init: RequestInit,
): Promise<Response> {
  const pair = Buffer.from(`${account.username}:${account.password}`).toString('base64');
  const response = await fetch(
    `${env.baseUrl}/api/v1/users/${encodeURIComponent(account.username)}/tokens${path}`,
    {
      ...init,
      redirect: 'error',
      headers: { Authorization: `Basic ${pair}`, 'Content-Type': 'application/json' },
    },
  );
  if (!response.ok) {
    throw new Error(
      `Token request for ${account.username} returned ${response.status}: ${await response.text()}`,
    );
  }
  return response;
}

export async function issueToken(
  account: PasswordAccount,
  name: string,
  scopes: readonly TokenScope[],
): Promise<string> {
  const body: Schemas['CreateAccessTokenOption'] = { name, scopes: [...scopes] };
  const response = await withPassword(account, '', { method: 'POST', body: JSON.stringify(body) });
  const { sha1 } = (await response.json()) as Schemas['AccessToken'];
  if (!sha1) throw new Error(`Gitea returned no token value for ${account.username}`);
  return sha1;
}

export async function revokeToken(account: PasswordAccount, name: string): Promise<void> {
  await withPassword(account, `/${encodeURIComponent(name)}`, { method: 'DELETE' });
}

/** Revokes tokens whose worker died before its own cleanup. Returns how many were left. */
export async function revokeLeftoverTokens(
  account: PasswordAccount,
  prefix: string,
): Promise<number> {
  const names: string[] = [];
  let page = 1;
  let tokens: Schemas['AccessToken'][];
  do {
    const response = await withPassword(account, `?limit=50&page=${page}`, { method: 'GET' });
    tokens = (await response.json()) as Schemas['AccessToken'][];
    names.push(...tokens.flatMap(({ name }) => (name?.startsWith(prefix) ? [name] : [])));
    page += 1;
  } while (tokens.length > 0);
  for (const name of names) await revokeToken(account, name);
  return names.length;
}
