// The API tests check the headers of an uploaded file. These check what a browser makes of them.
import { expect, test } from '../../../src/fixtures/index.ts';

/**
 * Reports in its own text whether it can use the session of the person who opened it. The test waits for
 * "blocked", which also proves that the script ran. If Gitea forbids scripts in such files, the test fails:
 * then nothing would show that the sandbox still works, and the test has to be written anew.
 */
const hostileImage = `
<svg xmlns="http://www.w3.org/2000/svg" width="400" height="80">
  <text id="storage" y="20">storage: script did not run</text>
  <text id="cookies" y="40">cookies: script did not run</text>
  <text id="settings" y="60">settings: script did not run</text>
  <script>
    const report = (id, result) => {
      document.getElementById(id).textContent = id + ': ' + result;
    };
    const attempt = (id, read) => {
      try {
        read();
        report(id, 'open');
      } catch {
        report(id, 'blocked');
      }
    };
    attempt('storage', () => localStorage.length);
    attempt('cookies', () => document.cookie);
    fetch('/user/settings')
      .then((response) => response.text())
      .then(() => report('settings', 'open'))
      .catch(() => report('settings', 'blocked'));
  </script>
</svg>`;

test.describe('As a reader', () => {
  test.use({ role: 'reader' });

  test(
    'a script in an uploaded SVG has no access to the session of the reader',
    { tag: '@smoke' },
    async ({ api, page, repositories }) => {
      const path = await repositories.create({ collaborators: { reader: 'read' } });
      await api.owner.call('post', '/repos/{owner}/{repo}/issues', {
        path,
        body: { title: 'SVG' },
      });
      const { browser_download_url: url = '' } = await api.owner.attach(
        { ...path, index: 1 },
        { name: 'image.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(hostileImage) },
      );

      await page.goto(url);

      await expect(page.getByText('storage: blocked', { exact: true })).toBeVisible();
      await expect(page.getByText('cookies: blocked', { exact: true })).toBeVisible();
      await expect(page.getByText('settings: blocked', { exact: true })).toBeVisible();
    },
  );

  test('markup in a file name is shown as text', async ({ api, app, repositories }) => {
    const path = await repositories.create({ collaborators: { reader: 'read' } });
    await api.owner.call('post', '/repos/{owner}/{repo}/issues', { path, body: { title: 'Name' } });
    const name = '<img src=x alt=injected>.txt';
    await api.owner.attach(
      { ...path, index: 1 },
      { name, mimeType: 'text/plain', buffer: Buffer.from('Text') },
    );

    await app.issue.goto(path, 1);

    await expect(app.issue.attachment(name)).toBeVisible();
    await expect(app.page.getByRole('img', { name: 'injected' })).toHaveCount(0);
  });
});
