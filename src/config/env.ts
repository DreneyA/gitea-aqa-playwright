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

/** The database checks are read-only, but they still must not reach a foreign server. */
function databaseHost(): string {
  const host = process.env.QA_DB_HOST ?? '127.0.0.1';
  if (host !== '127.0.0.1' && host !== 'postgres') {
    throw new Error(`Refusing to use the database on "${host}". Allowed: 127.0.0.1, postgres.`);
  }
  return host;
}

/** Where the tests read the recorded webhooks. Gitea itself uses the compose host name. */
function webhookReceiverUrl(): string {
  const url = process.env.WEBHOOK_RECEIVER_URL ?? 'http://127.0.0.1:18080';
  if (url !== 'http://127.0.0.1:18080' && url !== 'http://webhook-receiver:8080') {
    throw new Error(`Refusing to read webhooks from "${url}".`);
  }
  return url;
}

export const env = {
  baseUrl: assertLocalTarget(required('BASE_URL')).origin,
  adminUser: required('GITEA_ADMIN_USER'),
  adminPassword: required('GITEA_ADMIN_PASSWORD'),
  usersPassword: required('QA_USERS_PASSWORD'),
  webhookReceiverUrl: webhookReceiverUrl(),
  database: {
    host: databaseHost(),
    port: Number(required('QA_DB_PORT')),
    database: 'gitea',
    user: required('QA_DB_USER'),
    password: required('QA_DB_PASSWORD'),
  },
} as const;
