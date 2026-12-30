import { openWebhookEndpoint } from '../../../src/api/webhook-receiver.ts';
import { hookDeliveries } from '../../../src/db/queries.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

const repo = '/repos/{owner}/{repo}';

test.describe('As the owner', () => {
  test.use({ role: 'owner' });

  test('a failed webhook delivery is sent again by hand', async ({
    api,
    app,
    db,
    repositories,
  }) => {
    const path = await repositories.create();
    const endpoint = openWebhookEndpoint({ status: [500, 200] });
    const { id = 0 } = await api.owner.call('post', `${repo}/hooks`, {
      path,
      body: {
        type: 'gitea',
        active: true,
        events: ['issues'],
        config: { url: endpoint.url, content_type: 'json' },
      },
    });
    await api.owner.call('post', `${repo}/issues`, { path, body: { title: 'Lost' } });
    await expect.poll(() => hookDeliveries(db, id)).toMatchObject([{ status: 500 }]);
    const [failed] = await endpoint.deliveries();
    const deliveryId = failed?.headers['x-gitea-delivery'] ?? '';
    expect(deliveryId).not.toBe('');

    await app.webhook.goto(path, id);
    await expect(app.webhook.deliveries).toHaveCount(1);
    await app.webhook.sendAgain(deliveryId);

    await expect(app.webhook.deliveries).toHaveCount(2);
    await expect
      .poll(() => hookDeliveries(db, id))
      .toMatchObject([
        { succeeded: false, status: 500 },
        { succeeded: true, status: 200 },
      ]);
    const [, repeated] = await endpoint.deliveries();
    expect(repeated?.body).toBe(failed?.body);
  });
});
