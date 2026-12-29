import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assertLocalTarget } from './local-target.ts';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));

// Variables that are already set win over the file.
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set. Run "npm run stand:up", it generates .env.`);
  }
  return value;
}

export const env = {
  baseUrl: assertLocalTarget(required('BASE_URL')).origin,
  adminUser: required('GITEA_ADMIN_USER'),
  adminPassword: required('GITEA_ADMIN_PASSWORD'),
  usersPassword: required('QA_USERS_PASSWORD'),
} as const;
