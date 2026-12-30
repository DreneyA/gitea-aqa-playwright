import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { APIRequestContext } from '@playwright/test';
import { GiteaClient } from './client.ts';

function fakeContext(status: number, body = '') {
  const requested: string[] = [];
  const context = {
    fetch: (url: string) => {
      requested.push(url);
      return Promise.resolve({ status: () => status, text: () => Promise.resolve(body) });
    },
  } as unknown as APIRequestContext;
  return { requested, client: new GiteaClient(context) };
}

const issue = { owner: 'o', repo: 'r', index: 1 };
const file = { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('a') };

for (const url of ['https://gitea.com/attachments/1', 'http://example.com/', '//example.com/a']) {
  test(`never sends the token to ${url}`, async () => {
    const { client, requested } = fakeContext(200);
    await assert.rejects(client.statusOf(url), /Refusing to run/);
    await assert.rejects(client.download(url), /Refusing to run/);
    assert.deepEqual(requested, []);
  });
}

test('opens local absolute and relative URLs', async () => {
  const { client, requested } = fakeContext(200);
  assert.equal(await client.statusOf('http://localhost:3300/attachments/1'), 200);
  assert.equal(await client.statusOf('/attachments/1'), 200);
  assert.equal(requested.length, 2);
});

test('an upload reports a missing scope and any other failure', async () => {
  const scope = fakeContext(403, 'token does not have at least one of required scope(s)');
  await assert.rejects(scope.client.attach(issue, file), /lacks a scope/);
  await assert.rejects(fakeContext(422, '{}').client.attach(issue, file), /returned 422/);
});
