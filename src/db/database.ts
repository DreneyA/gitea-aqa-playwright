import pg from 'pg';
import { env } from '../config/env.ts';

// Ids and unix times are bigint. They fit into a number, and tests compare them with API values.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

/** Read access to the Gitea database. The role has no write privileges, see docker/postgres. */
export class Database {
  readonly #pool = new pg.Pool({ ...env.database, max: 2 });

  async rows<T extends object>(sql: string, params: readonly unknown[] = []): Promise<T[]> {
    const { rows } = await this.#pool.query<T>(sql, [...params]);
    return rows;
  }

  async close(): Promise<void> {
    await this.#pool.end();
  }
}
