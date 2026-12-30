// PostToolUse hook: lints the file that Claude has just written. Exit code 2 shows the errors to Claude.
// It does not see a file changed by a shell command. The lint in CI covers everything.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, relative } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const file = JSON.parse(readFileSync(0, 'utf8')).tool_input?.file_path;
if (!file || !existsSync(file)) process.exit(0);

const path = relative(root, file);
// Claude can also write outside the project, for example its own notes.
if (path.startsWith('..') || isAbsolute(path)) process.exit(0);

const run = (script, ...args) =>
  spawnSync(process.execPath, [script, ...args, path], { cwd: root, encoding: 'utf8' });

const checks = [run('node_modules/prettier/bin/prettier.cjs', '--check', '--ignore-unknown')];
if (/\.(ts|mjs|js)$/.test(path)) {
  checks.push(run('node_modules/eslint/bin/eslint.js', '--max-warnings=0', '--no-warn-ignored'));
}
const failed = checks.filter(({ status }) => status !== 0);
if (failed.length > 0) {
  console.error(failed.map(({ stdout, stderr }) => `${stdout}${stderr}`).join('\n'));
  process.exit(2);
}
