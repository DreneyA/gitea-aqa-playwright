// Defects that are built into the local database on purpose, one at a time. Each names the tests that must
// notice it. A fault is a trigger: it changes what Gitea stores, so to a test it looks like a bug in Gitea.

/** Users that a test creates are called aqa-<run>-<label>. The shared accounts, like aqa-owner, stay intact. */
const temporaryUser = `NEW.name LIKE 'aqa-%-%'`;

export interface Fault {
  readonly id: string;
  /** Row of the risk table in docs/test-strategy.md. */
  readonly risk: string;
  /** What a user of the broken Gitea would see. */
  readonly defect: string;
  readonly trigger: { readonly on: string; readonly body: string };
  /** Deletes the rows that the fault leaves behind. */
  readonly cleanup?: string;
  /** Test files to run. */
  readonly files: readonly string[];
  /** Tests that have to fail, with the title of their group: the same action is tested in several groups. */
  readonly caughtBy: readonly string[];
}

export const faults: readonly Fault[] = [
  {
    id: 'reader-writes',
    risk: 'R1',
    defect: 'Read access to a repository also gives write access',
    trigger: {
      on: 'INSERT OR UPDATE ON access',
      body: 'IF NEW.mode = 1 THEN NEW.mode := 2; END IF; RETURN NEW;',
    },
    files: ['api/rbac/rbac.spec.ts', 'api/privacy/repository-access.spec.ts'],
    caughtBy: [
      'Private repository › Create a file',
      'Private repository › Merge a pull request',
      'Repository access › a reader cannot create a file, a writer can',
    ],
  },
  {
    id: 'access-stays',
    risk: 'R1',
    defect: 'A removed collaborator keeps the access',
    trigger: { on: 'DELETE ON access', body: 'RETURN NULL;' },
    cleanup: 'DELETE FROM access WHERE repo_id NOT IN (SELECT id FROM repository)',
    files: ['api/privacy/repository-access.spec.ts'],
    caughtBy: ['Repository access › a removed collaborator loses access immediately'],
  },
  {
    id: 'private-is-public',
    risk: 'R2',
    defect: 'A private repository is created as a public one',
    trigger: { on: 'INSERT ON repository', body: 'NEW.is_private := false; RETURN NEW;' },
    files: ['api/privacy/repository-access.spec.ts', 'api/privacy/lists-and-search.spec.ts'],
    caughtBy: [
      'Repository access › an outsider cannot tell a private repository from a missing one',
      'repository search',
      'issue search',
    ],
  },
  {
    id: 'email-shown',
    risk: 'R2',
    defect: 'The setting that hides the email address is not saved',
    trigger: {
      on: 'UPDATE ON "user"',
      body: `IF ${temporaryUser} THEN NEW.keep_email_private := false; END IF; RETURN NEW;`,
    },
    files: ['api/privacy/personal-data.spec.ts'],
    caughtBy: [
      'a hidden email address is shown to nobody else',
      'a hidden email address cannot be confirmed through user search',
    ],
  },
  {
    id: 'rows-stay',
    risk: 'R3',
    defect: 'Deleting an issue forgets one table',
    trigger: { on: 'DELETE ON issue_label', body: 'RETURN NULL;' },
    cleanup: 'DELETE FROM issue_label WHERE issue_id NOT IN (SELECT id FROM issue)',
    files: ['api/integrity/deletion.spec.ts'],
    caughtBy: ['deleting an issue leaves no rows behind'],
  },
  {
    id: 'wrong-counter',
    risk: 'R3',
    defect: 'Closed issues are not counted',
    trigger: { on: 'UPDATE ON repository', body: 'NEW.num_closed_issues := 0; RETURN NEW;' },
    files: ['api/integrity/counters.spec.ts'],
    caughtBy: ['issue counters follow close, reopen and delete'],
  },
  {
    id: 'milestones-not-counted',
    risk: 'R3',
    defect: 'A repository does not count its milestones',
    trigger: { on: 'UPDATE ON repository', body: 'NEW.num_milestones := 0; RETURN NEW;' },
    files: ['api/integrity/counters.spec.ts'],
    caughtBy: ['a repository counts its milestones'],
  },
  {
    id: 'repositories-not-counted',
    risk: 'R3',
    defect: 'A user does not count their repositories',
    trigger: {
      on: 'UPDATE ON "user"',
      body: `IF ${temporaryUser} THEN NEW.num_repos := 0; END IF; RETURN NEW;`,
    },
    files: ['api/integrity/counters.spec.ts'],
    caughtBy: ['a user counts their repositories'],
  },
  {
    id: 'no-approval',
    risk: 'R4',
    defect: 'A protected branch forgets the number of required approvals',
    trigger: {
      on: 'INSERT OR UPDATE ON protected_branch',
      body: `NEW.config := regexp_replace(NEW.config, '"required_approvals":\\s*\\d+', '"required_approvals":0', 'i'); RETURN NEW;`,
    },
    files: ['api/rbac/branch-protection.spec.ts'],
    caughtBy: [
      'a writer cannot merge before the required approval, even by force',
      'a rule for administrators binds the owner and the site admin',
    ],
  },
  {
    id: 'migration-loses-date',
    risk: 'R6',
    defect: 'A migration loses the due date of a milestone',
    trigger: {
      on: 'INSERT OR UPDATE ON milestone',
      body: `IF EXISTS (SELECT FROM repository WHERE id = NEW.repo_id AND original_url <> '')
             THEN NEW.deadline_unix := 0; END IF; RETURN NEW;`,
    },
    files: ['api/migration/migration.spec.ts'],
    caughtBy: ['a migrated repository has the content of its source'],
  },
  {
    id: 'migration-reopens',
    risk: 'R6',
    defect: 'A migration opens closed milestones',
    trigger: {
      on: 'INSERT OR UPDATE ON milestone',
      body: `IF EXISTS (SELECT FROM repository WHERE id = NEW.repo_id AND original_url <> '')
             THEN NEW.is_closed := false; END IF; RETURN NEW;`,
    },
    files: ['api/migration/migration.spec.ts'],
    caughtBy: ['a migrated repository has the content of its source'],
  },
  {
    id: 'migration-releases',
    risk: 'R6',
    defect: 'A migration turns a pre-release into a release',
    trigger: {
      on: 'INSERT OR UPDATE ON release',
      body: `IF EXISTS (SELECT FROM repository WHERE id = NEW.repo_id AND original_url <> '')
             THEN NEW.is_prerelease := false; END IF; RETURN NEW;`,
    },
    files: ['api/migration/migration.spec.ts'],
    caughtBy: ['a migrated repository has the content of its source'],
  },
  {
    id: 'wrong-signature',
    risk: 'R7',
    defect: 'Webhooks are signed with another secret',
    trigger: { on: 'INSERT ON webhook', body: `NEW.secret := NEW.secret || 'x'; RETURN NEW;` },
    files: ['api/webhooks/webhooks.spec.ts'],
    caughtBy: [
      'a new issue is delivered with a valid signature',
      'a form delivery signs the payload field',
    ],
  },
];
