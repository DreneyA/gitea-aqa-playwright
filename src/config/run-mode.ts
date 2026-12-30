/**
 * True in the Playwright container, see the "playwright" service in compose.yaml. Snapshots are compared
 * only there, because pixels depend on the fonts of the system.
 */
export const inContainer = process.env.VISUAL_TESTS === '1';

/** Files of a run get their own folders in the container, so it never shares them with a run on the host. */
export const runFolder = (name: string): string => (inContainer ? `${name}-visual` : name);
