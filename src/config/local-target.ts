/** Hosts that can only be the local stand. `gitea` is the compose service name. */
const ALLOWED_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]', 'gitea']);

/**
 * Stops the run unless the URL points at the local stand.
 * The suite creates and deletes data, so a wrong target must fail before the first request.
 */
export function assertLocalTarget(rawUrl: string): URL {
  if (!URL.canParse(rawUrl)) {
    throw new Error(`BASE_URL is not a valid URL: "${rawUrl}"`);
  }
  const url = new URL(rawUrl);
  if (url.protocol !== 'http:' || !ALLOWED_HOSTS.has(url.hostname)) {
    throw new Error(
      `Refusing to run against "${url.origin}". ` +
        `Allowed: http:// on ${[...ALLOWED_HOSTS].join(', ')}.`,
    );
  }
  return url;
}
