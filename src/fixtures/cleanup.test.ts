import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { runCleanup, runCleanupInOrder } from './cleanup.ts';

for (const run of [runCleanup, runCleanupInOrder]) {
  test(`${run.name} finishes the other steps after a failure and reports every failure`, async () => {
    const done: string[] = [];
    const steps = [
      () => Promise.reject(new Error('first')),
      () => {
        done.push('second');
        return Promise.resolve();
      },
      () => Promise.reject(new Error('third')),
    ];

    await assert.rejects(run(steps), /first[\s\S]*third/);
    assert.deepEqual(done, ['second']);
  });
}

test('runCleanupInOrder starts a step only after the previous one has ended', async () => {
  const log: string[] = [];
  const step = (name: string, delay: number) => async () => {
    log.push(`${name} starts`);
    await setTimeout(delay);
    log.push(`${name} ends`);
  };

  await runCleanupInOrder([step('slow', 20), step('fast', 0)]);

  assert.deepEqual(log, ['slow starts', 'slow ends', 'fast starts', 'fast ends']);
});
