import { randomBytes } from 'node:crypto';
import { runId } from '../config/run-id.ts';

export const runPrefix = `aqa-${runId}-`;

/** Unique across tests, workers and repeats, and traceable to its run. */
export function uniqueName(label: string): string {
  return `${runPrefix}${label}-${randomBytes(4).toString('hex')}`;
}
