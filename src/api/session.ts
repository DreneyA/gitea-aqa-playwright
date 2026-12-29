import { request } from '@playwright/test';
import { env } from '../config/env.ts';
import { GiteaClient, type ClientOptions } from './client.ts';

export type Credentials =
  | { kind: 'token'; token: string }
  | { kind: 'basic'; username: string; password: string }
  | { kind: 'anonymous' };

function authorization(credentials: Credentials): Record<string, string> {
  switch (credentials.kind) {
    case 'token':
      return { Authorization: `token ${credentials.token}` };
    case 'basic': {
      const pair = `${credentials.username}:${credentials.password}`;
      return { Authorization: `Basic ${Buffer.from(pair).toString('base64')}` };
    }
    case 'anonymous':
      return {};
  }
}

export async function openClient(
  credentials: Credentials,
  options: ClientOptions = {},
): Promise<GiteaClient> {
  const context = await request.newContext({
    baseURL: env.baseUrl,
    extraHTTPHeaders: { Accept: 'application/json', ...authorization(credentials) },
  });
  return new GiteaClient(context, options);
}
