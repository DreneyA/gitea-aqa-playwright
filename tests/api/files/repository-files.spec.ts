import { env } from '../../../src/config/env.ts';
import { addFile } from '../../../src/fixtures/pull-requests.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

const contents = '/repos/{owner}/{repo}/contents/{filepath}';
const branch = '/repos/{owner}/{repo}/branches/{branch}';

// Such a file would change the settings of Git on the computer of everyone who clones the repository.
for (const filepath of [
  '.git/config',
  '.GIT/config',
  'folder/.git/hooks/post-checkout',
  'git~1/config',
]) {
  test(`a file cannot be written to ${filepath}`, async ({ api, repositories }) => {
    const path = { ...(await repositories.create()), filepath };
    const main = { path: { ...path, branch: 'main' } };
    const before = await api.owner.call('get', branch, main);

    const refused = await api.owner.send('post', contents, {
      path,
      body: { content: '', message: 'Add' },
    });

    expect(refused.status).toBe(422);
    const after = await api.owner.call('get', branch, main);
    expect(after.commit?.id).toBe(before.commit?.id);
  });
}

for (const [what, filepath] of [
  ['a relative', '../outside.txt'],
  ['an absolute', '/outside.txt'],
] as const) {
  test(`${what} path outside the repository is refused with a client error`, async ({
    api,
    repositories,
  }) => {
    const path = { ...(await repositories.create()), filepath };

    const { status, body } = await api.owner.send('post', contents, {
      path,
      body: { content: '', message: 'Add' },
    });

    test.fail(true, 'docs/findings.md F-12: Gitea answers 500 with an empty message');
    expect(String(status)).toMatch(/^4\d\d$/);
    expect(body).toHaveProperty('message', expect.stringMatching(/\S/));
  });
}

for (const [filepath, content, type] of [
  [
    'page.html',
    '<html><script>alert(document.cookie)</script></html>',
    'text/plain; charset=utf-8',
  ],
  [
    'image.svg',
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(document.cookie)</script></svg>',
    'image/svg+xml',
  ],
] as const) {
  test(`a raw ${filepath} from a repository cannot run scripts of the site`, async ({
    api,
    repositories,
  }) => {
    const path = await repositories.create();
    await addFile(api.owner, path, { filepath, content, branch: 'main' });

    for (const view of ['raw', 'media']) {
      const served = await api.owner.download(
        `${env.baseUrl}/${path.owner}/${path.repo}/${view}/branch/main/${filepath}`,
      );

      expect(served.status, view).toBe(200);
      expect(served.headers, view).toMatchObject({
        'content-type': type,
        'x-content-type-options': 'nosniff',
        'content-security-policy': expect.stringMatching(/(^|; *)sandbox\b(?!.*allow-same-origin)/),
      });
    }
  });
}
