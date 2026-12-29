import type { APIRequestContext } from '@playwright/test';
import type { ApiErrorBody, Method, PathFor, RequestOptions, SuccessBody } from './types.ts';

export interface ApiResult<T> {
  readonly status: number;
  readonly body: T | ApiErrorBody;
}

interface RawOptions {
  path?: Record<string, string | number>;
  query?: Record<string, unknown>;
  body?: unknown;
}

const API_PREFIX = '/api/v1';

/**
 * Gitea answers 403 both when the role is too weak and when the token scope is too narrow. A role test
 * that gets the second kind proves nothing, so the client reports it as a broken test setup.
 */
const SCOPE_ERROR = 'token does not have at least one of required scope(s)';

function buildUrl(template: string, { path = {}, query = {} }: RawOptions): string {
  const pathname = template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = path[name];
    if (value === undefined) {
      throw new Error(`Missing path parameter "${name}" for ${template}`);
    }
    // Gitea also accepts an encoded slash, so nested files and branches like feature/x work.
    return encodeURIComponent(value);
  });
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined) search.append(name, String(item));
    }
  }
  return `${API_PREFIX}${pathname}${search.size > 0 ? `?${search.toString()}` : ''}`;
}

function parseBody(text: string): unknown {
  if (text === '') return undefined;
  try {
    return JSON.parse(text);
  } catch {
    // Keep a non-JSON body readable: a test comparing it to JSON then fails with the real content.
    return text;
  }
}

/** Typed access to the Gitea REST API for one identity. */
export class GiteaClient {
  readonly #context: APIRequestContext;

  constructor(context: APIRequestContext) {
    this.#context = context;
  }

  /** Sends a request and returns any status. For tests that check the status. */
  async send<M extends Method, P extends PathFor<M>>(
    method: M,
    path: P,
    options: RequestOptions<M, P>,
  ): Promise<ApiResult<SuccessBody<M, P>>> {
    const raw = options as RawOptions;
    const response = await this.#context.fetch(buildUrl(path, raw), {
      method: method.toUpperCase(),
      // The base URL guard checks the first host only, so a redirect must not be followed.
      maxRedirects: 0,
      ...(raw.body === undefined ? {} : { data: raw.body }),
    });
    const status = response.status();
    const body = parseBody(await response.text()) as SuccessBody<M, P> | ApiErrorBody;
    if (status === 403 && JSON.stringify(body).includes(SCOPE_ERROR)) {
      throw new Error(
        `The token lacks a scope for ${method.toUpperCase()} ${path}: ${JSON.stringify(body)}`,
      );
    }
    return { status, body };
  }

  /** Sends a request that must succeed. For preparing data: a failure names the broken step. */
  async call<M extends Method, P extends PathFor<M>>(
    method: M,
    path: P,
    options: RequestOptions<M, P>,
  ): Promise<SuccessBody<M, P>> {
    const { status, body } = await this.send(method, path, options);
    if (status < 200 || status > 299) {
      throw new Error(
        `${method.toUpperCase()} ${path} returned ${status}: ${JSON.stringify(body)}`,
      );
    }
    return body as SuccessBody<M, P>;
  }

  async dispose(): Promise<void> {
    await this.#context.dispose();
  }
}
