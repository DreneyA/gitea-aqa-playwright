import { fileURLToPath } from 'node:url';
import type { TokenScope } from '../api/tokens.ts';
import { env } from './env.ts';

export type AccountRole = 'admin' | 'owner' | 'writer' | 'reader' | 'outsider';
export type Role = AccountRole | 'anonymous';

export interface Account {
  readonly username: string;
  readonly password: string;
  readonly scopes: readonly TokenScope[];
}

/**
 * Writer, reader and outsider get the same scopes on purpose. If the reader had a read-only token,
 * a 403 would prove the scope check and say nothing about the role check.
 */
const MEMBER_SCOPES = ['write:repository', 'write:issue'] as const satisfies TokenScope[];

export const accounts: Readonly<Record<AccountRole, Account>> = {
  admin: {
    username: env.adminUser,
    password: env.adminPassword,
    scopes: ['write:admin', 'write:repository'],
  },
  owner: {
    username: 'aqa-owner',
    password: env.usersPassword,
    // Gitea requires write:user in addition to write:repository to create a personal repository.
    scopes: [...MEMBER_SCOPES, 'write:user'],
  },
  writer: { username: 'aqa-writer', password: env.usersPassword, scopes: MEMBER_SCOPES },
  reader: { username: 'aqa-reader', password: env.usersPassword, scopes: MEMBER_SCOPES },
  outsider: { username: 'aqa-outsider', password: env.usersPassword, scopes: MEMBER_SCOPES },
};

export const accountRoles = Object.keys(accounts) as AccountRole[];

export function storageStatePath(role: AccountRole): string {
  return fileURLToPath(new URL(`../../.auth/${role}.json`, import.meta.url));
}
