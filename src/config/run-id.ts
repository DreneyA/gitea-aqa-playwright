// Set by the main process when it loads the config, then inherited by every worker.
process.env.AQA_RUN_ID ??= Date.now().toString(36);

/** Marks everything created by this run, so the final sweep never touches another run's data. */
export const runId = process.env.AQA_RUN_ID;
