import { fileURLToPath } from 'node:url';
import type { TokenScope } from '../api/tokens.ts';
import { env } from './env.ts';
import { runFolder } from './run-mode.ts';

export type AccountRole = 'admin' | 'owner' | 'writer' | 'reader' | 'outsider';
export type Role = AccountRole | 'anonymous';

export interface Account {
  readonly username: string;
  readonly password: string;
  readonly scopes: readonly TokenScope[];
}

/**
 * Every role gets the same scopes: exactly the areas that the role tests touch. If the reader had a
 * narrower token, a 403 would prove the scope check and say nothing about the role check.
 */
const ROLE_SCOPES = [
  'write:issue',
  'write:organization',
  'write:repository',
  'write:user',
] as const satisfies TokenScope[];

export const accounts: Readonly<Record<AccountRole, Account>> = {
  admin: {
    username: env.adminUser,
    password: env.adminPassword,
    scopes: [...ROLE_SCOPES, 'write:admin'],
  },
  owner: {
    username: 'aqa-owner',
    password: env.usersPassword,
    scopes: ROLE_SCOPES,
  },
  writer: { username: 'aqa-writer', password: env.usersPassword, scopes: ROLE_SCOPES },
  reader: { username: 'aqa-reader', password: env.usersPassword, scopes: ROLE_SCOPES },
  outsider: { username: 'aqa-outsider', password: env.usersPassword, scopes: ROLE_SCOPES },
};

export const accountRoles = Object.keys(accounts) as AccountRole[];

export function storageStatePath(role: AccountRole): string {
  return fileURLToPath(new URL(`../../${runFolder('.auth')}/${role}.json`, import.meta.url));
}
