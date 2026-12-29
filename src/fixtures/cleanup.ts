export type CleanupStep = () => Promise<void>;

/** Runs every step even if some fail, then reports all failures together. */
export async function runCleanup(steps: readonly CleanupStep[]): Promise<void> {
  const results = await Promise.allSettled(steps.map((step) => step()));
  const failures = results.flatMap((result) =>
    result.status === 'rejected' ? [String(result.reason)] : [],
  );
  if (failures.length > 0) throw new Error(`Cleanup failed:\n- ${failures.join('\n- ')}`);
}
