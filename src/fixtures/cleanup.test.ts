import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runCleanup } from './cleanup.ts';

test('runs the remaining steps after a failure and reports every failure', async () => {
  const done: string[] = [];
  const steps = [
    () => Promise.reject(new Error('first')),
    () => {
      done.push('second');
      return Promise.resolve();
    },
    () => Promise.reject(new Error('third')),
  ];

  await assert.rejects(runCleanup(steps), /first[\s\S]*third/);
  assert.deepEqual(done, ['second']);
});
