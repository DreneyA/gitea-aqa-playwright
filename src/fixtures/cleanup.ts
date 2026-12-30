export type CleanupStep = () => Promise<void>;

function report(results: readonly PromiseSettledResult<void>[]): void {
  const failures = results.flatMap((result) =>
    result.status === 'rejected' ? [String(result.reason)] : [],
  );
  if (failures.length > 0) throw new Error(`Cleanup failed:\n- ${failures.join('\n- ')}`);
}

/** Runs every step even if some fail, then reports all failures together. */
export async function runCleanup(steps: readonly CleanupStep[]): Promise<void> {
  report(await Promise.allSettled(steps.map((step) => step())));
}

/** The same, one step at a time, for steps that disturb each other or depend on the order. */
export async function runCleanupInOrder(steps: readonly CleanupStep[]): Promise<void> {
  const results: PromiseSettledResult<void>[] = [];
  for (const step of steps) results.push(...(await Promise.allSettled([step()])));
  report(results);
}
