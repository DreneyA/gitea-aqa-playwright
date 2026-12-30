import type { APIRequestContext, APIResponse } from '@playwright/test';
import { assertLocalTarget } from '../config/local-target.ts';
import type {
  ApiErrorBody,
  Method,
  PathFor,
  RepositoryRef,
  RequestOptions,
  Schemas,
  SuccessBody,
} from './types.ts';

export interface ApiResult<T> {
  readonly status: number;
  readonly body: T | ApiErrorBody;
}

export interface ClientOptions {
  /** Return a 403 caused by the token scope instead of throwing. Only for tests of the scopes. */
  readonly returnScopeErrors?: boolean;
}

export interface DownloadedFile {
  readonly status: number;
  /** Names are in lower case. */
  readonly headers: Readonly<Record<string, string>>;
  readonly content: Buffer;
}

export interface UploadedFile {
  readonly name: string;
  readonly mimeType: string;
  readonly buffer: Buffer;
  /** Replaces the name. A form cannot carry every character, a query parameter can. */
  readonly nameInQuery?: string;
}

interface RawOptions {
  path?: Record<string, string | number>;
  query?: Record<string, unknown>;
  body?: unknown;
}

type FetchOptions = NonNullable<Parameters<APIRequestContext['fetch']>[1]> & { method: string };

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
  readonly #returnScopeErrors: boolean;

  constructor(context: APIRequestContext, { returnScopeErrors = false }: ClientOptions = {}) {
    this.#context = context;
    this.#returnScopeErrors = returnScopeErrors;
  }

  /** Sends a request and returns any status. For tests that check the status. */
  async send<M extends Method, P extends PathFor<M>>(
    method: M,
    path: P,
    options: RequestOptions<M, P>,
  ): Promise<ApiResult<SuccessBody<M, P>>> {
    const raw = options as RawOptions;
    const { status, body } = await this.#request(buildUrl(path, raw), {
      method: method.toUpperCase(),
      ...(raw.body === undefined ? {} : { data: raw.body }),
    });
    return { status, body: body as SuccessBody<M, P> | ApiErrorBody };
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

  /** Attaches a file to an issue and returns any status. The typed methods cover JSON bodies only. */
  async sendAttachment(
    issue: RepositoryRef & { index: number },
    { nameInQuery, ...file }: UploadedFile,
  ): Promise<ApiResult<Schemas['Attachment']>> {
    const url = buildUrl('/repos/{owner}/{repo}/issues/{index}/assets', {
      path: { ...issue },
      query: { name: nameInQuery },
    });
    const { status, body } = await this.#request(url, {
      method: 'POST',
      multipart: { attachment: file },
    });
    return { status, body: body as Schemas['Attachment'] | ApiErrorBody };
  }

  /** Attaches a file to an issue and must succeed. */
  async attach(
    issue: RepositoryRef & { index: number },
    file: UploadedFile,
  ): Promise<Schemas['Attachment']> {
    const { status, body } = await this.sendAttachment(issue, file);
    if (status !== 201) {
      throw new Error(`Attaching ${file.name} returned ${status}: ${JSON.stringify(body)}`);
    }
    return body as Schemas['Attachment'];
  }

  /** Reads a page or a file outside the API, for example an attachment. Returns the status only. */
  async statusOf(url: string): Promise<number> {
    return (await this.#fetch(url, { method: 'GET' })).status();
  }

  /** Reads a file outside the API with its headers: they decide what a browser does with it. */
  async download(url: string): Promise<DownloadedFile> {
    const response = await this.#fetch(url, { method: 'GET' });
    return {
      status: response.status(),
      headers: response.headers(),
      content: await response.body(),
    };
  }

  async dispose(): Promise<void> {
    await this.#context.dispose();
  }

  async #request(url: string, options: FetchOptions): Promise<{ status: number; body: unknown }> {
    const response = await this.#fetch(url, options);
    const status = response.status();
    const text = await response.text();
    if (!this.#returnScopeErrors && status === 403 && text.includes(SCOPE_ERROR)) {
      throw new Error(`The token lacks a scope for ${options.method} ${url}: ${text}`);
    }
    return { status, body: parseBody(text) };
  }

  async #fetch(url: string, options: FetchOptions): Promise<APIResponse> {
    // An absolute URL from a response would take the token to any host. The base matters only for
    // relative URLs, which Playwright resolves against the checked BASE_URL.
    assertLocalTarget(new URL(url, 'http://localhost').href);
    try {
      // For the same reason a redirect is not followed.
      return await this.#context.fetch(url, { ...options, maxRedirects: 0 });
    } catch (error) {
      // Playwright appends a call log with the Authorization header. It must not reach a report.
      const [reason] = String(error).split('\n');
      // eslint-disable-next-line preserve-caught-error -- the cause carries the same header
      throw new Error(`${options.method} ${url} failed: ${reason}`);
    }
  }
}
