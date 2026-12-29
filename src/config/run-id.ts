import { randomBytes } from 'node:crypto';

// Set by the main process when it loads the config, then inherited by every worker.
// The random part separates two runs that start in the same millisecond.
process.env.AQA_RUN_ID ||= `${Date.now().toString(36)}${randomBytes(2).toString('hex')}`;

/** Marks everything created by this run, so the final sweep never touches another run's data. */
export const runId = process.env.AQA_RUN_ID;
