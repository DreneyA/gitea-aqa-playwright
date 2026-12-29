import type { components, paths } from './schema.gen.d.ts';

export type Schemas = components['schemas'];
export type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** Paths that support the given method. */
export type PathFor<M extends Method> = {
  [P in keyof paths]: paths[P][M] extends { responses: unknown } ? P : never;
}[keyof paths];

type Operation<M extends Method, P extends PathFor<M>> = paths[P][M];
type SuccessStatus = 200 | 201 | 202 | 204 | 205;

type JsonContent<R> = R extends { content: { 'application/json': infer Body } } ? Body : undefined;

/** Body of a successful response, `undefined` when the operation returns no content. */
export type SuccessBody<M extends Method, P extends PathFor<M>> =
  Operation<M, P> extends { responses: infer R }
    ? { [S in Extract<keyof R, SuccessStatus>]: JsonContent<R[S]> }[Extract<keyof R, SuccessStatus>]
    : never;

type PathOption<Op> = Op extends { parameters: { path: infer Params } }
  ? { path: Params }
  : { path?: never };

type QueryOption<Op> = Op extends { parameters: { query?: infer Query } }
  ? { query?: Query }
  : { query?: never };

type BodyOption<Op> = Op extends { requestBody?: infer Body }
  ? [NonNullable<Body>] extends [never]
    ? { body?: never }
    : NonNullable<Body> extends { content: { 'application/json': infer Json } }
      ? { body: Json }
      : { body?: never }
  : { body?: never };

// Distributes over operations: intersecting the parts of each operation separately keeps the type
// small. Intersecting three unions of 600 operations is more than the compiler accepts.
type Options<Op> = Op extends unknown ? PathOption<Op> & QueryOption<Op> & BodyOption<Op> : never;

export type RequestOptions<M extends Method, P extends PathFor<M>> = Options<Operation<M, P>>;

export interface ApiErrorBody {
  message: string;
  url: string;
}

export interface RepositoryRef {
  readonly owner: string;
  readonly repo: string;
}
