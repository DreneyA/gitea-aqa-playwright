// Creates .env with random secrets on first run. An existing .env is never changed:
// the passwords in it belong to the already initialised database volume.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const target = new URL('../.env', import.meta.url);
const template = new URL('../.env.example', import.meta.url);

if (existsSync(target)) {
  console.log('.env already exists, keeping it');
} else {
  const content = readFileSync(template, 'utf8').replaceAll('<generated>', () =>
    randomBytes(24).toString('hex'),
  );
  writeFileSync(target, content, { mode: 0o600 });
  console.log('.env created with generated secrets');
}
