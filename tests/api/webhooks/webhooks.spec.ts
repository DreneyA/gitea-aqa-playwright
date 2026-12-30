// Gitea sends real requests to the receiver from compose.yaml, and the tests read what arrived.
import { createHmac } from 'node:crypto';
import type { GiteaClient } from '../../../src/api/client.ts';
import type { RepositoryRef, Schemas } from '../../../src/api/types.ts';
import {
  openWebhookEndpoint,
  type Delivery,
  type WebhookEndpoint,
} from '../../../src/api/webhook-receiver.ts';
import { accounts } from '../../../src/config/roles.ts';
import { hookDeliveries } from '../../../src/db/queries.ts';
import { addFile } from '../../../src/fixtures/pull-requests.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

const repo = '/repos/{owner}/{repo}';
const secret = 'webhook-secret-value';

type HookOptions = Partial<Schemas['CreateHookOption']> & { contentType?: 'json' | 'form' };

async function addHook(
  client: GiteaClient,
  path: RepositoryRef,
  url: string,
  { contentType = 'json', ...options }: HookOptions = {},
): Promise<number> {
  const { id = 0 } = await client.call('post', `${repo}/hooks`, {
    path,
    body: {
      type: 'gitea',
      active: true,
      events: ['issues'],
      config: { url, content_type: contentType, secret },
      ...options,
    },
  });
  return id;
}

const openIssue = (client: GiteaClient, path: RepositoryRef, title: string) =>
  client.call('post', `${repo}/issues`, { path, body: { title, body: 'Text with ünïcode & <b>' } });

const sign = (content: string): string =>
  createHmac('sha256', secret).update(content).digest('hex');

async function received(endpoint: WebhookEndpoint, count: number): Promise<Delivery[]> {
  await expect.poll(async () => (await endpoint.deliveries()).length).toBe(count);
  return endpoint.deliveries();
}

const titles = (deliveries: Delivery[]): string[] =>
  deliveries.map(({ body }) => (JSON.parse(body) as { issue: { title: string } }).issue.title);

test(
  'a new issue is delivered with a valid signature',
  { tag: '@smoke' },
  async ({ api, repositories }) => {
    const path = await repositories.create({ collaborators: { writer: 'write' } });
    const endpoint = openWebhookEndpoint();
    await addHook(api.owner, path, endpoint.url);

    const issue = await openIssue(api.writer, path, 'Signed');

    const [delivery] = await received(endpoint, 1);
    expect(delivery).toMatchObject({
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-gitea-event': 'issues',
        'x-gitea-signature': sign(delivery?.body ?? ''),
        'x-hub-signature-256': `sha256=${sign(delivery?.body ?? '')}`,
      },
    });
    expect(JSON.parse(delivery?.body ?? '')).toMatchObject({
      action: 'opened',
      number: issue.number,
      issue: { id: issue.id, title: 'Signed', body: issue.body },
      repository: { full_name: `${path.owner}/${path.repo}`, private: true },
      sender: { login: accounts.writer.username },
    });
    expect(JSON.stringify(delivery)).not.toContain(secret);
  },
);

test('a form delivery signs the payload field', async ({ api, repositories }) => {
  const path = await repositories.create();
  const endpoint = openWebhookEndpoint();
  await addHook(api.owner, path, endpoint.url, { contentType: 'form' });

  await openIssue(api.owner, path, 'As a form');

  const [delivery] = await received(endpoint, 1);
  const payload = new URLSearchParams(delivery?.body).get('payload') ?? '';
  expect(delivery?.headers).toMatchObject({
    'content-type': 'application/x-www-form-urlencoded',
    'x-gitea-signature': sign(payload),
  });
  expect(JSON.parse(payload)).toMatchObject({ issue: { title: 'As a form' } });
});

test('a push is delivered with its commit, only for the chosen branches', async ({
  api,
  repositories,
}) => {
  const path = await repositories.create();
  const all = openWebhookEndpoint();
  const releases = openWebhookEndpoint();
  await addHook(api.owner, path, all.url, { events: ['push'] });
  await addHook(api.owner, path, releases.url, { events: ['push'], branch_filter: 'release/*' });

  await addFile(api.owner, path, { filepath: 'main.txt', branch: 'main' });
  await addFile(api.owner, path, { filepath: 'release.txt', branch: 'release/1' });

  const refs = (deliveries: Delivery[]) =>
    deliveries.map(({ body }) => (JSON.parse(body) as { ref: string }).ref).sort();
  const pushes = await received(all, 2);
  expect(refs(pushes)).toEqual(['refs/heads/main', 'refs/heads/release/1']);
  expect(refs(await received(releases, 1))).toEqual(['refs/heads/release/1']);
  const main = await api.owner.call('get', `${repo}/branches/{branch}`, {
    path: { ...path, branch: 'main' },
  });
  const toMain = pushes.find(({ body }) => body.includes('"refs/heads/main"'));
  expect(JSON.parse(toMain?.body ?? '')).toMatchObject({
    after: main.commit?.id,
    total_commits: 1,
    commits: [{ id: main.commit?.id, added: ['main.txt'] }],
    pusher: { login: accounts.owner.username },
  });
});

test('only an active webhook gets events, and only those it subscribed to', async ({
  api,
  db,
  repositories,
}) => {
  const path = await repositories.create();
  const active = openWebhookEndpoint();
  const inactive = openWebhookEndpoint();
  const activeId = await addHook(api.owner, path, active.url, { events: ['issue_comment'] });
  const inactiveId = await addHook(api.owner, path, inactive.url, {
    active: false,
    events: ['issue_comment'],
  });

  await openIssue(api.owner, path, 'Not subscribed');
  await api.owner.call('post', `${repo}/issues/{index}/comments`, {
    path: { ...path, index: 1 },
    body: { body: 'Subscribed' },
  });

  const [delivery] = await received(active, 1);
  expect(delivery?.headers['x-gitea-event']).toBe('issue_comment');
  // A queued event has a row before it is sent, so this does not depend on time.
  const queued = await db.rows(
    'SELECT hook_id, event_type FROM hook_task WHERE hook_id = ANY($1)',
    [[activeId, inactiveId]],
  );
  expect(queued).toEqual([{ hook_id: activeId, event_type: 'issue_comment' }]);
  expect(await inactive.deliveries()).toEqual([]);
});

test('an authorization header is sent but never shown again', async ({ api, db, repositories }) => {
  const path = await repositories.create();
  const endpoint = openWebhookEndpoint();
  const authorization = 'Bearer webhook-token-value';
  const id = await addHook(api.owner, path, endpoint.url, { authorization_header: authorization });

  await openIssue(api.owner, path, 'Authorized');

  const [delivery] = await received(endpoint, 1);
  expect(delivery?.headers.authorization).toBe(authorization);
  await expect.poll(() => hookDeliveries(db, id)).toHaveLength(1);
  const shown = await api.owner.call('get', `${repo}/hooks/{id}`, { path: { ...path, id } });
  const history = await db.rows('SELECT * FROM hook_task WHERE hook_id = $1', [id]);
  expect(JSON.stringify(history)).toContain('******');
  expect(JSON.stringify([shown, history])).not.toContain('webhook-token-value');
});

test('events of one moment are all delivered, each exactly once', async ({ api, repositories }) => {
  const path = await repositories.create();
  const endpoint = openWebhookEndpoint();
  await addHook(api.owner, path, endpoint.url);
  const expected = Array.from({ length: 10 }, (_, index) => `Issue ${index}`);

  await Promise.all(expected.map((title) => openIssue(api.owner, path, title)));

  const deliveries = await received(endpoint, expected.length);
  expect(titles(deliveries).sort()).toEqual(expected.toSorted());
  const ids = new Set(deliveries.map(({ headers }) => headers['x-gitea-delivery']));
  expect(ids.size).toBe(expected.length);
});

test('a webhook of an organization gets events of its repositories', async ({
  api,
  organizations,
  repositories,
}) => {
  const org = await organizations.create();
  const path = await repositories.create({ org });
  const endpoint = openWebhookEndpoint();
  await api.owner.call('post', '/orgs/{org}/hooks', {
    path: { org },
    body: {
      type: 'gitea',
      active: true,
      events: ['issues'],
      config: { url: endpoint.url, content_type: 'json' },
    },
  });

  await openIssue(api.owner, path, 'In an organization');

  expect(titles(await received(endpoint, 1))).toEqual(['In an organization']);
});

test('an error of the receiver is recorded and does not stop the next event', async ({
  api,
  db,
  repositories,
}) => {
  const path = await repositories.create();
  const endpoint = openWebhookEndpoint({ status: [500, 200] });
  const id = await addHook(api.owner, path, endpoint.url);

  await openIssue(api.owner, path, 'Lost');
  await expect
    .poll(() => hookDeliveries(db, id))
    .toEqual([{ succeeded: false, status: 500, error: null }]);
  await openIssue(api.owner, path, 'Delivered');
  await expect.poll(() => hookDeliveries(db, id)).toHaveLength(2);

  expect((await hookDeliveries(db, id))[1]).toEqual({ succeeded: true, status: 200, error: null });
  // Gitea does not retry on its own. The failed event is sent again only by hand.
  expect(titles(await endpoint.deliveries())).toEqual(['Lost', 'Delivered']);
});

test('a slow receiver is cut off and does not affect another webhook', async ({
  api,
  db,
  repositories,
}) => {
  const path = await repositories.create();
  // Twice DELIVER_TIMEOUT of the stand.
  const slow = openWebhookEndpoint({ delayMs: 4000 });
  const healthy = openWebhookEndpoint();
  const slowId = await addHook(api.owner, path, slow.url);
  const healthyId = await addHook(api.owner, path, healthy.url);

  await openIssue(api.owner, path, 'Timeout');

  await expect
    .poll(() => hookDeliveries(db, slowId), { timeout: 10_000 })
    .toEqual([{ succeeded: false, status: 0, error: 'timeout' }]);
  await expect
    .poll(() => hookDeliveries(db, healthyId))
    .toEqual([{ succeeded: true, status: 200, error: null }]);
});

// The stand lets a webhook reach only port 8080 of the receiver, see [egress] in compose.yaml.
for (const [what, address] of [
  ['the database server', 'http://postgres:5432/'],
  ['Gitea itself', 'http://localhost:3300/api/v1/version'],
  ['another port of the receiver', 'http://webhook-receiver:9999/'],
] as const) {
  test(`a webhook to ${what} is blocked`, async ({ api, db, repositories }) => {
    const path = await repositories.create();
    const id = await addHook(api.owner, path, address);

    await openIssue(api.owner, path, 'Blocked');

    await expect
      .poll(() => hookDeliveries(db, id))
      .toEqual([{ succeeded: false, status: 0, error: 'blocked' }]);
  });
}

test('a redirect from an allowed receiver does not lead to a blocked address', async ({
  api,
  db,
  repositories,
}) => {
  const path = await repositories.create();
  const allowed = openWebhookEndpoint();
  const toAllowed = openWebhookEndpoint({ status: [307], redirectTo: allowed.url });
  const toBlocked = openWebhookEndpoint({ status: [307], redirectTo: 'http://postgres:5432/' });
  await addHook(api.owner, path, toAllowed.url);
  const id = await addHook(api.owner, path, toBlocked.url);

  await openIssue(api.owner, path, 'Redirected');

  // Gitea follows redirects, so the second hook is stopped by the rule and not by chance.
  await received(allowed, 1);
  await expect
    .poll(() => hookDeliveries(db, id))
    .toEqual([{ succeeded: false, status: 0, error: 'blocked' }]);
  expect(await toBlocked.deliveries()).toHaveLength(1);
});
