import { Ajv, type ErrorObject, type ValidateFunction } from 'ajv';
import addFormats from 'ajv-formats';
import { env } from '../config/env.ts';
import type { Method, PathFor } from './types.ts';

interface Schema {
  $ref?: string;
  properties?: object;
  additionalProperties?: unknown;
}
interface Response {
  $ref?: string;
  content?: { 'application/json'?: { schema: Schema } };
}
interface OpenApiDocument {
  paths: Record<string, Record<string, { responses: Record<string, Response> }>>;
  components: { schemas: Record<string, Schema>; responses: Record<string, Response> };
}

/** Names the kind of difference and the field, without its position in the response. */
function describe({ instancePath, keyword, params, data }: ErrorObject): string {
  const field = instancePath.split('/').findLast((part) => !/^\d*$/.test(part)) ?? '(body)';
  if (keyword === 'additionalProperties') {
    return `undocumented: ${(params as { additionalProperty: string }).additionalProperty}`;
  }
  if (keyword === 'type' && data === null) return `null: ${field}`;
  if (keyword === 'format' && data === '') return `empty: ${field}`;
  return `${keyword}: ${field}`;
}

/**
 * Compares responses with the OpenAPI document that the running Gitea publishes.
 *
 * The published schemas allow any extra field, so an undocumented field would go unnoticed. The copy
 * used here forbids extra fields. Nothing else is changed: known differences are listed by the tests.
 */
export class Contract {
  readonly #document: OpenApiDocument;
  readonly #ajv: Ajv;

  constructor(document: OpenApiDocument) {
    for (const schema of Object.values(document.components.schemas)) {
      if (schema.properties) schema.additionalProperties ??= false;
    }
    this.#document = document;
    this.#ajv = new Ajv({ allErrors: true, strict: false, verbose: true });
    addFormats.default(this.#ajv);
    // Go integer types, no string format to check.
    for (const format of ['int64', 'uint32', 'uint64']) this.#ajv.addFormat(format, true);
    this.#ajv.addSchema({ $id: 'gitea', ...document });
  }

  static async load(): Promise<Contract> {
    const response = await fetch(`${env.baseUrl}/openapi3.v1.json`, { redirect: 'error' });
    if (!response.ok) throw new Error(`Cannot read the OpenAPI document: ${response.status}`);
    return new Contract((await response.json()) as OpenApiDocument);
  }

  /** Lists every difference between the response and its documentation, sorted, without repeats. */
  deviations<M extends Method>(
    method: M,
    path: PathFor<M>,
    { status, body }: { status: number; body: unknown },
  ): string[] {
    const responses = this.#document.paths[path]?.[method]?.responses ?? {};
    // "default" describes errors, so it must not hide an undocumented success status.
    const documented = responses[status] ?? (status >= 400 ? responses.default : undefined);
    if (!documented) return [`undocumented status: ${status}`];

    const schema = this.#resolve(documented).content?.['application/json']?.schema;
    if (!schema) return body === undefined ? [] : ['undocumented body'];
    if (body === undefined) return ['missing body'];

    const validate = this.#compile(schema);
    if (validate(body)) return [];
    return [...new Set((validate.errors ?? []).map(describe))].sort();
  }

  #resolve(response: Response): Response {
    const name = response.$ref?.split('/').at(-1);
    if (!name) return response;
    const target = this.#document.components.responses[name];
    if (!target) throw new Error(`Unknown response ${name} in the OpenAPI document`);
    return target;
  }

  #compile(schema: Schema): ValidateFunction {
    // References inside the document are relative to its root.
    const absolute = JSON.parse(JSON.stringify(schema).replaceAll('"#/', '"gitea#/')) as Schema;
    return this.#ajv.compile(absolute);
  }
}
