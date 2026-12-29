// Creates .env with random secrets, or adds keys that are missing from it.
// Existing values are never changed: they belong to the already initialised database volume.
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const target = new URL('../.env', import.meta.url);
const template = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');

const withSecrets = (text) => text.replaceAll('<generated>', () => randomBytes(24).toString('hex'));
const keyOf = (line) => /^([A-Z0-9_]+)=/.exec(line)?.[1];

if (!existsSync(target)) {
  writeFileSync(target, withSecrets(template), { mode: 0o600 });
  console.log('.env created with generated secrets');
} else {
  const present = new Set(readFileSync(target, 'utf8').split('\n').map(keyOf));
  const missing = template.split('\n').filter((line) => keyOf(line) && !present.has(keyOf(line)));
  if (missing.length > 0) {
    appendFileSync(target, `\n${withSecrets(missing.join('\n'))}\n`);
    console.log(`.env: added ${missing.map(keyOf).join(', ')}`);
  }
}
