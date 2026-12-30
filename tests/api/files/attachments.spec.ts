import { randomBytes } from 'node:crypto';
import { zipArchive } from '../../../src/builders/files.ts';
import type { GiteaClient, UploadedFile } from '../../../src/api/client.ts';
import type { RepositoryRef } from '../../../src/api/types.ts';
import { expect, test as base } from '../../../src/fixtures/index.ts';

/** MAX_SIZE in compose.yaml. */
const LIMIT = 1024 * 1024;

const program = Buffer.concat([Buffer.from('MZ\x90\x00', 'latin1'), randomBytes(300)]);
const webPage = Buffer.from('<html><script>alert(1)</script></html>');
const text = Buffer.from('Text');

const file = (
  name: string,
  buffer = text,
  mimeType = 'application/octet-stream',
): UploadedFile => ({
  name,
  buffer,
  mimeType,
});

const test = base.extend<{ issue: RepositoryRef & { index: number } }>({
  issue: async ({ api, repositories }, use) => {
    const path = await repositories.create();
    await api.owner.call('post', '/repos/{owner}/{repo}/issues', {
      path,
      body: { title: 'Issue with files' },
    });
    await use({ ...path, index: 1 });
  },
});

const listFiles = (client: GiteaClient, path: RepositoryRef & { index: number }) =>
  client.call('get', '/repos/{owner}/{repo}/issues/{index}/assets', { path });

test('a file of exactly the maximum size is accepted, one byte more is not', async ({
  api,
  issue,
}) => {
  const largest = await api.owner.attach(issue, file('largest.txt', Buffer.alloc(LIMIT, 'a')));
  const tooLarge = await api.owner.sendAttachment(
    issue,
    file('too-large.txt', Buffer.alloc(LIMIT + 1, 'a')),
  );

  expect(largest.size).toBe(LIMIT);
  expect(tooLarge).toMatchObject({
    status: 413,
    body: { message: `attachment exceeds limit ${LIMIT}` },
  });
  expect((await listFiles(api.owner, issue)).map(({ name }) => name)).toEqual(['largest.txt']);
});

for (const [what, upload] of [
  ['a program', file('run.exe', program)],
  ['a program declared as an image', file('run.exe', program, 'image/png')],
  ['a program with an upper-case extension', file('RUN.EXE', program)],
  ['a program behind a second extension', file('photo.png.exe', program)],
  ['a program whose name looks reversed', file('photo\u202Egnp.exe', program)],
  ['a web page', file('page.html', webPage, 'text/html')],
  ['a file without an extension', file('README', program)],
] as const) {
  test(`${what} is refused`, async ({ api, issue }) => {
    const refused = await api.owner.sendAttachment(issue, upload);

    expect(refused).toMatchObject({
      status: 422,
      body: { message: expect.stringContaining('forbidden file extension or type') as unknown },
    });
    expect(await listFiles(api.owner, issue)).toEqual([]);
  });
}

// Gitea checks the extension, so a renamed file gets in. A browser must then not run it: the type is
// taken from the content, guessing is off, and scripts have no access to the site.
for (const [what, content, type] of [
  ['A program', program, 'application/octet-stream'],
  ['A web page', webPage, 'text/plain; charset=utf-8'],
] as const) {
  test(`${what.toLowerCase()} renamed to an image is not served as an image`, async ({
    api,
    issue,
  }) => {
    const { browser_download_url: url = '' } = await api.owner.attach(
      issue,
      file('photo.png', content, 'image/png'),
    );

    const served = await api.owner.download(url);

    expect(served.status).toBe(200);
    expect(served.content.equals(content)).toBe(true);
    expect(served.headers).toMatchObject({
      'content-type': type,
      'x-content-type-options': 'nosniff',
      'content-security-policy': expect.stringMatching(/(^|; *)sandbox\b(?!.*allow-same-origin)/),
    });
  });
}

const inQuery = (name: string): UploadedFile => ({ ...file('a.txt'), nameInQuery: name });

// The name goes into a response header. The plain form of it is cleaned. The encoded one keeps every
// character, so what is saved to a disk is up to the browser, see the observations in docs/findings.md.
for (const [what, upload, header] of [
  ['a path', file('../../../etc/passwd.txt'), 'inline; filename=passwd.txt'],
  ['a path in the query', inQuery('../../../etc/passwd.txt'), 'inline; filename=passwd.txt'],
  [
    'a line break and a header',
    inQuery('a"\r\nX-Injected: 1\r\n.txt'),
    `inline; filename="a\\"__X-Injected: 1__.txt"; filename*=utf-8''a%22%0D%0AX-Injected%3A%201%0D%0A.txt`,
  ],
  [
    'a mark that reverses text',
    file('photo\u202Egnp.txt'),
    "inline; filename=photo_gnp.txt; filename*=utf-8''photo%E2%80%AEgnp.txt",
  ],
] as const) {
  test(`a name with ${what} cannot change the response headers`, async ({ api, issue }) => {
    const attached = await api.owner.attach(issue, upload);

    const served = await api.owner.download(attached.browser_download_url ?? '');

    expect(served.status).toBe(200);
    expect(served.headers['content-disposition']).toBe(header);
    expect(served.headers).not.toHaveProperty('x-injected');
    expect(served.content.equals(text)).toBe(true);
  });
}

test('a name that is too long is refused with a client error', async ({ api, issue }) => {
  const name = (length: number) => `${'n'.repeat(length - '.txt'.length)}.txt`;
  await api.owner.attach(issue, file(name(255)));

  const { status, body } = await api.owner.sendAttachment(issue, file(name(256)));

  test.fail(true, 'docs/findings.md F-11: Gitea answers 500 with an empty message');
  expect(String(status)).toMatch(/^4\d\d$/);
  expect(body).toHaveProperty('message', expect.stringMatching(/\S/));
});

for (const [what, archive] of [
  ['that unpacks outside its folder', zipArchive('../../../tmp/evil.txt', text)],
  ['that unpacks to 1000 times its size', zipArchive('zeros.bin', Buffer.alloc(20 * LIMIT))],
] as const) {
  test(`an archive ${what} is stored as it is and never unpacked`, async ({ api, issue }) => {
    const attached = await api.owner.attach(issue, file('archive.zip', archive, 'application/zip'));

    const served = await api.owner.download(attached.browser_download_url ?? '');

    expect(attached.size).toBe(archive.length);
    expect(served.headers['content-type']).toBe('application/octet-stream');
    expect(served.content.equals(archive)).toBe(true);
  });
}
