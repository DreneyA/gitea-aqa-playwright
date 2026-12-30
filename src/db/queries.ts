import type { Database } from './database.ts';

/** Gitea stores access levels as numbers, see models/perm/access_mode.go. */
export const accessMode = { read: 1, write: 2, admin: 3 } as const;

/** Direct access to a repository, calculated by Gitea from ownership and collaborators. */
export async function storedAccess(
  db: Database,
  repoId: number,
  username: string,
): Promise<number | null> {
  const [row] = await db.rows<{ mode: number }>(
    `SELECT a.mode FROM access a JOIN "user" u ON u.id = a.user_id
     WHERE a.repo_id = $1 AND u.lower_name = lower($2)`,
    [repoId, username],
  );
  return row?.mode ?? null;
}

/**
 * The highest access to code that teams give a user. The tests create teams with
 * rights per unit. Gitea does not copy those to the access table: they stay in these rows.
 */
export async function teamAccess(
  db: Database,
  repoId: number,
  username: string,
): Promise<number | null> {
  const [row] = await db.rows<{ mode: number | null }>(
    `SELECT max(tu.access_mode) AS mode
     FROM team_repo tr
     JOIN team_unit tu ON tu.team_id = tr.team_id AND tu.type = 1
     JOIN team_user m ON m.team_id = tr.team_id
     JOIN "user" u ON u.id = m.uid
     WHERE tr.repo_id = $1 AND u.lower_name = lower($2)`,
    [repoId, username],
  );
  return row?.mode ?? null;
}

interface Counters {
  issues: number;
  closedIssues: number;
  pulls: number;
  closedPulls: number;
}

/** Counters that Gitea keeps on the repository row, next to the same numbers counted from issues. */
export async function repositoryCounters(
  db: Database,
  repoId: number,
): Promise<{ stored: Counters; counted: Counters }> {
  const [stored] = await db.rows<Counters>(
    `SELECT num_issues AS issues, num_closed_issues AS "closedIssues",
            num_pulls AS pulls, num_closed_pulls AS "closedPulls"
     FROM repository WHERE id = $1`,
    [repoId],
  );
  const [counted] = await db.rows<Counters>(
    `SELECT count(*) FILTER (WHERE NOT is_pull) AS issues,
            count(*) FILTER (WHERE NOT is_pull AND is_closed) AS "closedIssues",
            count(*) FILTER (WHERE is_pull) AS pulls,
            count(*) FILTER (WHERE is_pull AND is_closed) AS "closedPulls"
     FROM issue WHERE repo_id = $1`,
    [repoId],
  );
  if (!stored || !counted) throw new Error(`Repository ${repoId} is not in the database`);
  return { stored, counted };
}

/** How many times the timeline of an issue says that it was closed. */
export async function closeEvents(db: Database, issueId: number): Promise<number> {
  const CLOSE = 2;
  const rows = await db.rows('SELECT id FROM comment WHERE issue_id = $1 AND type = $2', [
    issueId,
    CLOSE,
  ]);
  return rows.length;
}

interface HookDelivery {
  succeeded: boolean;
  status: number;
  error: string | null;
}

/** Finished deliveries of a webhook, oldest first. The API does not show them. */
export async function hookDeliveries(db: Database, hookId: number): Promise<HookDelivery[]> {
  // Gitea marks a task as delivered before it sends the request. The response is stored after it.
  return db.rows<HookDelivery>(
    `SELECT is_succeed AS succeeded, (response_content::json ->> 'status')::int AS status,
            response_content::json ->> 'error_type' AS error
     FROM hook_task WHERE hook_id = $1 AND response_content <> '' ORDER BY id`,
    [hookId],
  );
}

/** The merged state is spread over two tables: the pull request and the issue it extends. */
export async function mergedPullRequest(db: Database, repoId: number): Promise<object | undefined> {
  const [row] = await db.rows(
    `SELECT p.has_merged, p.merged_commit_id, i.is_closed, u.lower_name AS merger
     FROM pull_request p JOIN issue i ON i.id = p.issue_id JOIN "user" u ON u.id = p.merger_id
     WHERE p.base_repo_id = $1`,
    [repoId],
  );
  return row;
}

/**
 * Tables with rows that point to the given id through one of the columns.
 *
 * The schema has no foreign keys, so the tables are found by column name. A table added by a future
 * version is then checked too.
 */
export async function tablesReferencing(
  db: Database,
  columns: readonly string[],
  id: number,
): Promise<string[]> {
  const candidates = await db.rows<{ table: string; column: string }>(
    `SELECT c.table_name AS "table", c.column_name AS "column"
     FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name)
     WHERE table_schema = 'public' AND t.table_type = 'BASE TABLE'
       AND c.data_type IN ('smallint', 'integer', 'bigint') AND c.column_name = ANY($1)`,
    [columns],
  );
  // Without this a misspelled or renamed column would find no rows and look like a clean database.
  const unknown = columns.filter((name) => !candidates.some(({ column }) => column === name));
  if (unknown.length > 0) throw new Error(`No table has the column ${unknown.join(', ')}`);
  const union = candidates
    .map(
      ({ table, column }) =>
        `SELECT '${table}' AS name WHERE EXISTS (SELECT 1 FROM "${table}" WHERE "${column}" = $1)`,
    )
    .join(' UNION ');
  const rows = await db.rows<{ name: string }>(union, [id]);
  return rows.map(({ name }) => name).sort();
}
