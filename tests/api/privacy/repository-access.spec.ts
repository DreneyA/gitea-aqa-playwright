import { accounts } from '../../../src/config/roles.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

test.describe('Repository access', { tag: '@smoke' }, () => {
  test('an outsider cannot tell a private repository from a missing one', async ({
    api,
    repositories,
  }) => {
    const existing = await repositories.create({ private: true });
    const missing = repositories.reserve();

    const forExisting = await api.outsider.send('get', '/repos/{owner}/{repo}', { path: existing });
    const forMissing = await api.outsider.send('get', '/repos/{owner}/{repo}', { path: missing });

    expect(forExisting.status).toBe(404);
    expect(forExisting).toEqual(forMissing);
  });

  test('a reader cannot create a file, a writer can', async ({ api, repositories }) => {
    const ref = await repositories.create({ collaborators: { reader: 'read', writer: 'write' } });
    const file = {
      path: { ...ref, filepath: 'notes.txt' },
      body: { message: 'Add notes', content: Buffer.from('hello').toString('base64') },
    };

    const byReader = await api.reader.send(
      'post',
      '/repos/{owner}/{repo}/contents/{filepath}',
      file,
    );
    const afterReader = await api.owner.send('get', '/repos/{owner}/{repo}/contents/{filepath}', {
      path: file.path,
    });
    const byWriter = await api.writer.send(
      'post',
      '/repos/{owner}/{repo}/contents/{filepath}',
      file,
    );

    expect(byReader.status).toBe(403);
    expect(afterReader.status, 'the rejected request must not create the file').toBe(404);
    expect(byWriter.status).toBe(201);
  });

  test('a removed collaborator loses access immediately', async ({ api, repositories }) => {
    const path = await repositories.create({ collaborators: { reader: 'read' } });
    const before = await api.reader.send('get', '/repos/{owner}/{repo}', { path });
    expect(before.status).toBe(200);

    await api.owner.call('delete', '/repos/{owner}/{repo}/collaborators/{collaborator}', {
      path: { ...path, collaborator: accounts.reader.username },
    });

    const after = await api.reader.send('get', '/repos/{owner}/{repo}', { path });
    expect(after.status).toBe(404);
  });
});
