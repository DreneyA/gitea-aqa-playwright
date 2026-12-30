// Runs Playwright in the container of compose.yaml: node scripts/playwright-container.mjs [arguments]
import { spawnSync } from 'node:child_process';

// On Linux the container writes to the project folder as the current user, not as root. Docker Desktop on
// Windows and macOS maps the owner itself, and Windows has no user id.
const user = process.getuid ? ['--user', `${process.getuid()}:${process.getgid()}`] : [];
const command = ['npx', 'playwright', 'test', ...process.argv.slice(2)];
const { status, error } = spawnSync(
  'docker',
  ['compose', 'run', '--rm', ...user, 'playwright', ...command],
  { stdio: 'inherit' },
);
if (error) throw error;
process.exit(status ?? 1);
