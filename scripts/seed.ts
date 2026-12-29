// Creates the role accounts. Safe to run again: existing accounts are checked, not changed.
import { spawnSync } from 'node:child_process';
import { openClient } from '../src/api/session.ts';
import { accounts, type Account } from '../src/config/roles.ts';

async function canSignIn(account: Account): Promise<boolean> {
  const client = await openClient({ kind: 'basic', ...account });
  try {
    const { status } = await client.send('get', '/user', {});
    return status === 200;
  } finally {
    await client.dispose();
  }
}

/** The first admin cannot be created through the API. The password goes through stdin. */
function createAdmin({ username, password }: Account): void {
  const command = [
    'compose exec -T -u git gitea gitea admin user create --admin --must-change-password=false',
    `--username ${username} --email ${username}@example.test --password-file -`,
  ].join(' ');
  const result = spawnSync('docker', command.split(' '), { input: password, encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`Cannot create the site admin:\n${result.stdout}${result.stderr}`);
  }
}

const { admin, ...members } = accounts;

if (!(await canSignIn(admin))) createAdmin(admin);

const adminClient = await openClient({ kind: 'basic', ...admin });
try {
  for (const member of Object.values(members)) {
    if (await canSignIn(member)) continue;
    await adminClient.call('post', '/admin/users', {
      body: {
        username: member.username,
        email: `${member.username}@example.test`,
        password: member.password,
        must_change_password: false,
      },
    });
  }
} finally {
  await adminClient.dispose();
}
console.log(
  `Seeded: ${Object.values(accounts)
    .map((account) => account.username)
    .join(', ')}`,
);
