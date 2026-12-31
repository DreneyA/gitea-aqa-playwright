# gitea-aqa-playwright

[![Full run](https://github.com/DreneyA/gitea-aqa-playwright/actions/workflows/full.yml/badge.svg?branch=main)](https://github.com/DreneyA/gitea-aqa-playwright/actions/workflows/full.yml)

Test automation for a self-hosted [Gitea](https://about.gitea.com) 29.0.0 with Playwright and TypeScript. It
checks what hurts most in a Git server: who can do what, whether private data stays private, whether the API
keeps its contract, and whether the database agrees with the API.

One command starts Gitea, PostgreSQL and a webhook receiver in Docker, creates the accounts and runs
everything. Nothing is mocked.

**Status:** API access control, privacy, contract, data integrity, migration, webhooks, files, races, UI journeys,
accessibility and a short load test are covered. What is missing on purpose: [limits](#limits).

## Run it

You need Docker with Compose, and Node.js 24 to 26.

```sh
npm ci
npm run e2e
```

`npm run stand:down` removes the stand and its data. More commands are [below](#commands).

## Coverage

Counted by `playwright test --list`, not by hand. CI fails if the numbers are outdated.

<!-- begin:coverage -->

| Area                     | What is checked                                                                                     |   Tests |
| ------------------------ | --------------------------------------------------------------------------------------------------- | ------: |
| `tests/api/rbac`         | Role × action matrix, token scopes, teams, forks, branch protection                                 |      62 |
| `tests/api/privacy`      | Private data in direct requests, lists, search, feeds and error texts; foreign ids (IDOR)           |      33 |
| `tests/api/contract`     | Real responses against the OpenAPI document of the running server                                   |      24 |
| `tests/api/integrity`    | PostgreSQL after API operations: rights, counters, links, leftovers of deletes                      |      22 |
| `tests/api/migration`    | Copy of a repository against its source, repeat, wrong token or address, blocked hosts              |      13 |
| `tests/api/webhooks`     | Signature, payload, filters, a failing or slow receiver, blocked addresses, redirects               |      13 |
| `tests/api/files`        | Size, type, renamed files, hostile names and archives, how files are served                         |      25 |
| `tests/api/concurrency`  | Parallel merge, create, close and delete: one effect, a clear answer                                |       6 |
| `tests/ui/journeys`      | Sign-up, sign-in, sessions, repositories, issues, review and merge, organizations, webhooks, search |      34 |
| `tests/ui/files`         | An uploaded SVG with a script, markup in a file name                                                |       2 |
| `tests/ui/concurrency`   | Double clicks and a merge from an outdated window                                                   |       4 |
| `tests/ui/accessibility` | WCAG 2.1 AA with axe on 12 pages against a baseline of known violations                             |      12 |
| `tests/visual`           | Snapshots of the sign-in form, rendered Markdown and code                                           |       3 |
| **Total**                |                                                                                                     | **253** |

A matrix test checks one action for all 6 roles: 48 tests cover 288 role and action pairs.

<!-- end:coverage -->

## Defects found in Gitea

| Id                            | Defect                                                                      | Severity |
| ----------------------------- | --------------------------------------------------------------------------- | -------- |
| [F-01](docs/findings.md#f-01) | Deleting an organization that has repositories returns `500`                | Medium   |
| [F-02](docs/findings.md#f-02) | Deleting an issue leaves wrong counters on its labels                       | Medium   |
| [F-03](docs/findings.md#f-03) | Deleting an organization leaves rows in three tables                        | Low      |
| [F-04](docs/findings.md#f-04) | Deleting a fork together with its source ends in a deadlock                 | Medium   |
| [F-05](docs/findings.md#f-05) | The activity feed crashes while a repository is being deleted               | Low      |
| [F-06](docs/findings.md#f-06) | Issues created while their repository is being deleted stay in the database | Low      |
| [F-07](docs/findings.md#f-07) | The second of two parallel merges gets `500` instead of a reason            | Low      |
| [F-08](docs/findings.md#f-08) | A repository name taken at the same moment gives `500` instead of `409`     | Low      |
| [F-09](docs/findings.md#f-09) | A migration with a rejected token gives `500` instead of a reason           | Low      |
| [F-10](docs/findings.md#f-10) | A review does not update the comment counter of its pull request            | Low      |
| [F-11](docs/findings.md#f-11) | A file name of more than 255 characters gives `500`                         | Low      |
| [F-12](docs/findings.md#f-12) | A file path outside the repository gives `500`                              | Low      |
| [F-13](docs/findings.md#f-13) | A migrated approval loses its commit and no longer looks outdated           | Medium   |
| [F-14](docs/findings.md#f-14) | A menu item is torn in two when the page arrives in parts                   | Low      |
| [F-15](docs/findings.md#f-15) | A migrated milestone without a due date gets the year 9999                  | Low      |

All except F-05 and F-06 have tests marked with `test.fail`: the assertion states the correct behaviour, and
the test reports when Gitea fixes it.

Reported upstream so far: F-02 as [go-gitea/gitea#41365](https://github.com/go-gitea/gitea/issues/41365), F-13 as
[go-gitea/gitea#41366](https://github.com/go-gitea/gitea/issues/41366) and F-15 as
[go-gitea/gitea#41377](https://github.com/go-gitea/gitea/issues/41377). Differences between the API and its
documentation are listed separately in [contract deviations](docs/contract-deviations.md).

## Where to look first

| File                                                                                       | What it shows                                                              |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| [`docs/test-strategy.md`](docs/test-strategy.md)                                           | Risks in order of damage, the layer that covers each, and what is left out |
| [`rbac/matrix.ts`](tests/api/rbac/matrix.ts)                                               | Access rules as data: the tests and the tables below come from it          |
| [`integrity/deletion.spec.ts`](tests/api/integrity/deletion.spec.ts)                       | What a delete leaves in a database without foreign keys                    |
| [`concurrency/parallel-requests.spec.ts`](tests/api/concurrency/parallel-requests.spec.ts) | Races: one effect, a clear answer, and three defects that they showed      |
| [`fixtures/index.ts`](src/fixtures/index.ts)                                               | Roles, test data, and cleanup that also runs after a failure               |
| [`config/local-target.ts`](src/config/local-target.ts)                                     | The guard that refuses any server except the local stand                   |

## Do the tests notice a defect?

`npm run test:faults` breaks the local stand on purpose. A trigger in the database changes what Gitea stores, one
defect at a time, and the tests of that area run. The run fails if a named test does not turn red, or turns red for
another reason than its assertion. First the same tests must pass without a fault.

The first tries found four defects that no test noticed: two counters and two fields of a migration. The tests for them
were added, and one of them found F-15 at once.

<!-- begin:faults -->

| Risk | Built-in defect                                             | Tests that fail |
| ---- | ----------------------------------------------------------- | --------------: |
| R1   | Read access to a repository also gives write access         |        11 of 51 |
| R1   | A removed collaborator keeps the access                     |          1 of 3 |
| R2   | A private repository is created as a public one             |          5 of 9 |
| R2   | The setting that hides the email address is not saved       |          2 of 6 |
| R3   | Deleting an issue forgets one table                         |          1 of 6 |
| R3   | Closed issues are not counted                               |          1 of 9 |
| R3   | A repository does not count its milestones                  |          1 of 9 |
| R3   | A user does not count their repositories                    |          1 of 9 |
| R4   | A protected branch forgets the number of required approvals |          3 of 4 |
| R6   | A migration loses the due date of a milestone               |         3 of 13 |
| R6   | A migration opens closed milestones                         |         2 of 13 |
| R6   | A migration turns a pre-release into a release              |         2 of 13 |
| R7   | Webhooks are signed with another secret                     |         2 of 13 |

The risks are numbered as in the [test strategy](docs/test-strategy.md).

<!-- end:faults -->

The faults cover the API tests. The browser tests, the contract and the files have none yet.

## Response time

`npm run load` sends a fixed number of requests per second to three endpoints for 30 seconds with k6. Each stands for
one kind of work: many database queries, a permission filter, reading from Git.

<!-- begin:load -->

| Endpoint          | p95 in 3 runs, ms | Limit for p95, ms |
| ----------------- | ----------------: | ----------------: |
| List of 50 issues |     295, 319, 297 |               640 |
| Repository search |        67, 74, 65 |               150 |
| Content of a file |        27, 31, 27 |                70 |

Measured on 2026-12-30 with Gitea 29.0.0, 5 requests per second to each endpoint at the same time, on AMD Ryzen 7 5700X3D, 16 threads, Windows 11, Docker Desktop (WSL 2, 16 CPUs, 15.6 GiB). The limit is about twice the slowest run.

<!-- end:load -->

The limits hold for this machine. They catch a clear slowdown, they are not a promise about Gitea. CI runs only
`npm run load:smoke`, which checks the answers and not the time: the speed of a shared runner changes from run to run.

The rate was chosen by measuring. At 10 requests per second the p95 of the issue list was three times higher, and at
20 the server could not keep up. The reason is in the
[observations](docs/findings.md#observations): a page of 50 issues costs about 770 SQL statements.

## Built with an AI agent

The agent works under the same rules as a person. Where a program can check a rule, a program does.

| Part                                             | What it does                                                                                                     |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| [`CLAUDE.md`](CLAUDE.md)                         | Boundaries and test rules: local stand only, facts before code, no weakened assertions                           |
| [Skills](.claude/skills)                         | Step by step: `new-api-test`, `new-ui-test`, `triage-failure`. Each ends with a proof that the test can fail     |
| [Hooks](.claude/hooks)                           | Lint after each edit. Before the agent may finish: typecheck and the tests that its changes affect               |
| [ESLint rule](eslint-rules/no-hidden-bans.ts)    | Finds ways around the bans that `eslint-plugin-playwright` does not see, such as `querySelector` in `evaluate()` |
| [Affected tests](scripts/impact/select-specs.ts) | Follows the imports from the changed files to the tests. When it is not sure, it runs everything                 |

## Architecture

```mermaid
flowchart LR
  subgraph tests
    rbac[RBAC matrix as data]
    privacy[privacy and IDOR]
    contract[contract]
    integrity[data integrity]
    integrations[migration, webhooks, files]
    races[races]
    ui[UI journeys]
    a11y[WCAG 2.1 AA with axe]
    visual[visual snapshots]
  end

  subgraph framework[src]
    fixtures[fixtures<br/>roles, test data, cleanup]
    api[api<br/>typed client, ajv contract]
    db[db<br/>SELECT only]
    pages[pages<br/>Page Objects]
  end

  subgraph docker[Docker Compose, localhost only]
    gitea[Gitea 29.0.0]
    postgres[(PostgreSQL 18)]
    receiver[webhook receiver]
    k6[k6]
  end

  tests --> fixtures
  fixtures --> api & db & pages
  api -- REST, one token per role --> gitea
  pages -- browser --> gitea
  db -- read-only role --> postgres
  gitea --> postgres
  gitea -- signed webhooks --> receiver
  gitea -- migration from itself --> gitea
  tests -- recorded deliveries --> receiver
  gitea -. OpenAPI document .-> api
  k6 -- fixed request rate --> gitea
```

## Access matrix

Generated from [`tests/api/rbac/matrix.ts`](tests/api/rbac/matrix.ts), the same data that the tests use.
Expected values follow the
[Gitea permission rules](https://docs.gitea.com/usage/access-control/permissions). Someone without access to
a private repository gets `404`, which hides that it exists. A member with too few rights gets `403`.

### Private repository

<!-- begin:matrix:private-repository -->

| Action                            | admin  | owner  | writer | reader | outsider | anonymous |
| --------------------------------- | ------ | ------ | ------ | ------ | -------- | --------- |
| View the repository               | ✅ 200 | ✅ 200 | ✅ 200 | ✅ 200 | ⛔ 404   | ⛔ 404    |
| Read a file                       | ✅ 200 | ✅ 200 | ✅ 200 | ✅ 200 | ⛔ 404   | ⛔ 404    |
| Create a file                     | ✅ 201 | ✅ 201 | ✅ 201 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Create a branch                   | ✅ 201 | ✅ 201 | ✅ 201 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Delete a branch                   | ✅ 204 | ✅ 204 | ✅ 204 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| List issues                       | ✅ 200 | ✅ 200 | ✅ 200 | ✅ 200 | ⛔ 404   | ⛔ 404    |
| Open an issue                     | ✅ 201 | ✅ 201 | ✅ 201 | ✅ 201 | ⛔ 404   | ⛔ 404    |
| Comment on an issue               | ✅ 201 | ✅ 201 | ✅ 201 | ✅ 201 | ⛔ 404   | ⛔ 404    |
| Close another user's issue        | ✅ 201 | ✅ 201 | ✅ 201 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Lock an issue                     | ✅ 204 | ✅ 204 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Delete an issue                   | ✅ 204 | ✅ 204 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Create a label                    | ✅ 201 | ✅ 201 | ✅ 201 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Label an issue                    | ✅ 200 | ✅ 200 | ✅ 200 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Create a milestone                | ✅ 201 | ✅ 201 | ✅ 201 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Open a pull request from a branch | ✅ 201 | ✅ 201 | ✅ 201 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Review a pull request             | ✅ 200 | ✅ 200 | ✅ 200 | ✅ 200 | ⛔ 404   | ⛔ 404    |
| Merge a pull request              | ✅ 200 | ✅ 200 | ✅ 200 | ⛔ 405 | ⛔ 404   | ⛔ 404    |
| Create a release                  | ✅ 201 | ✅ 201 | ✅ 201 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| List collaborators                | ✅ 200 | ✅ 200 | ✅ 200 | ✅ 200 | ⛔ 404   | ⛔ 404    |
| Add a collaborator                | ✅ 204 | ✅ 204 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| List webhooks                     | ✅ 200 | ✅ 200 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Create a webhook                  | ✅ 201 | ✅ 201 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| List deploy keys                  | ✅ 200 | ✅ 200 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Protect a branch                  | ✅ 201 | ✅ 201 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Change repository settings        | ✅ 200 | ✅ 200 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Transfer the repository           | ✅ 202 | ✅ 201 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Delete the repository             | ✅ 204 | ✅ 204 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |

<!-- end:matrix:private-repository -->

<details>
<summary>Public repository, private organization, site administration</summary>

### Public repository

<!-- begin:matrix:public-repository -->

| Action                | admin  | owner  | writer | reader | outsider | anonymous |
| --------------------- | ------ | ------ | ------ | ------ | -------- | --------- |
| Read a file           | ✅ 200 | ✅ 200 | ✅ 200 | ✅ 200 | ✅ 200   | ✅ 200    |
| Open an issue         | ✅ 201 | ✅ 201 | ✅ 201 | ✅ 201 | ✅ 201   | ⛔ 401    |
| Create a file         | ✅ 201 | ✅ 201 | ✅ 201 | ⛔ 403 | ⛔ 403   | ⛔ 401    |
| Merge a pull request  | ✅ 200 | ✅ 200 | ✅ 200 | ⛔ 405 | ⛔ 405   | ⛔ 401    |
| List webhooks         | ✅ 200 | ✅ 200 | ⛔ 403 | ⛔ 403 | ⛔ 403   | ⛔ 401    |
| Delete the repository | ✅ 204 | ✅ 204 | ⛔ 403 | ⛔ 403 | ⛔ 403   | ⛔ 401    |

<!-- end:matrix:public-repository -->

### Private organization

The writer and the reader are members through different teams. The private team belongs to the writer.

<!-- begin:matrix:organization -->

| Action                       | admin  | owner  | writer | reader | outsider | anonymous |
| ---------------------------- | ------ | ------ | ------ | ------ | -------- | --------- |
| View the organization        | ✅ 200 | ✅ 200 | ✅ 200 | ✅ 200 | ⛔ 404   | ⛔ 404    |
| List members                 | ✅ 200 | ✅ 200 | ✅ 200 | ✅ 200 | ⛔ 404   | ⛔ 404    |
| View a private team          | ✅ 200 | ✅ 200 | ✅ 200 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Create a team                | ✅ 201 | ✅ 201 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Add a team member            | ✅ 204 | ✅ 204 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Create a repository          | ✅ 201 | ✅ 201 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| List webhooks                | ✅ 200 | ✅ 200 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Change organization settings | ✅ 200 | ✅ 200 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |
| Delete the organization      | ✅ 204 | ✅ 204 | ⛔ 403 | ⛔ 403 | ⛔ 404   | ⛔ 404    |

<!-- end:matrix:organization -->

### Site administration

Every role uses a token with the `write:admin` scope, so only the role can cause a `403`.

<!-- begin:matrix:site -->

| Action               | admin  | owner  | writer | reader | outsider | anonymous |
| -------------------- | ------ | ------ | ------ | ------ | -------- | --------- |
| List users           | ✅ 200 | ⛔ 403 | ⛔ 403 | ⛔ 403 | ⛔ 403   | ⛔ 401    |
| List email addresses | ✅ 200 | ⛔ 403 | ⛔ 403 | ⛔ 403 | ⛔ 403   | ⛔ 401    |
| List organizations   | ✅ 200 | ⛔ 403 | ⛔ 403 | ⛔ 403 | ⛔ 403   | ⛔ 401    |
| List system webhooks | ✅ 200 | ⛔ 403 | ⛔ 403 | ⛔ 403 | ⛔ 403   | ⛔ 401    |
| Make a user an admin | ✅ 200 | ⛔ 403 | ⛔ 403 | ⛔ 403 | ⛔ 403   | ⛔ 401    |
| Delete a user        | ✅ 204 | ⛔ 403 | ⛔ 403 | ⛔ 403 | ⛔ 403   | ⛔ 401    |

<!-- end:matrix:site -->

</details>

## Decisions and trade-offs

- **A `403` can lie.** Gitea returns `403` for a weak role and also for a narrow token scope. A role test with
  a narrow token passes even if the role check is broken. The API client therefore throws on a scope error,
  and scopes have their own tests.
- **SQL only for what the API cannot show**: stored rights, counters, rows left after a delete. The schema has
  no foreign keys, so a forgotten table is a real risk. The tests find dependent tables by column name, and a
  table added by a future version is checked too. The database role can only read.
- **The contract check is strict, and its exceptions are explicit.** The published schemas have no nullable
  fields and allow any extra field. Loosening the check would hide problems, so each endpoint lists its exact
  known differences.
- **Every test creates its own data** and deletes it, also after a failure. A final sweep covers a crashed
  worker. The price is a slower suite, the gain is any order and full parallelism.
- **A private object is searched for twice**: by someone who has access, then by someone who has not. An empty
  list proves nothing if the search is broken for everybody.
- **Webhooks go to a real receiver, not to a mock.** It records the raw bytes, because the signature covers them.
  Each test has its own address, and the address says how to answer: with an error, late, or with a redirect.
- **A migration is tested as an ETL job**: compare source and copy field by field, repeat it, break the input. That
  comparison found a wrong counter in the source (F-10) and an approval that lost its commit in the copy (F-13).
- **The accessibility baseline is exact.** Gitea breaks WCAG rules on every page. The
  [baseline](tests/ui/accessibility/baseline.ts) stores how many elements break each rule, and why. One more is
  a new defect, one less is an outdated baseline. Both fail.
- **Snapshots exist in one environment.** They are made and compared in the Playwright container, on every
  machine and in CI. There are only 3, for things that a functional test cannot see.
- **Chromium runs everything, Firefox and WebKit run `@smoke`.** Most risks here are on the server and do not
  depend on the browser.
- **The load test fixes the request rate, not the number of users.** With a fixed number of users a slow server gets
  fewer requests, and the result looks better than it is. A wrong or empty answer fails the run: it is also fast.
- **A pull request runs `@smoke` and the affected tests, `main` runs everything.** The selection can be wrong, so it
  never replaces the full run.
- **The tests refuse to run against anything but the local stand.** They create and delete data.
- **A flaky test fails the run.** It is listed separately in the job summary and does not count as a pass.

Risks, priorities and what is left out on purpose: [test strategy](docs/test-strategy.md).

## Commands

| Command                              | Purpose                                                               |
| ------------------------------------ | --------------------------------------------------------------------- |
| `npm run e2e`                        | Start the stand, install browsers, run all tests except snapshots     |
| `npm test`                           | All tests against the running stand                                   |
| `npm run test:smoke`                 | Tests tagged `@smoke`                                                 |
| `npm run test:affected`              | Tests that the changes of the branch can break                        |
| `npm run load` / `load:smoke`        | Load test with time limits / a short run that checks only the answers |
| `npm run test:faults`                | Break the stand on purpose and check that the tests notice            |
| `npm run test:visual`                | Compare snapshots in the Playwright container (3.6 GB image)          |
| `npm run test:unit`                  | Tests of the framework itself                                         |
| `npm run typecheck` / `npm run lint` | Static checks                                                         |
| `npm run gen:api`                    | Regenerate API types from the running Gitea                           |
| `npm run docs:update`                | Regenerate the tables of this page                                    |
| `npm run stand:up` / `stand:down`    | Start the stand / remove it together with its data                    |

## Limits

- One Gitea version, one database. SSH, LDAP, OAuth, packages, Actions and LFS are out of scope.
- The contract check cannot notice a missing field where the document declares no required fields: 221 of 270
  schemas.
- Axe finds only a part of accessibility problems. Keyboard use and screen readers are not tested.
- A migration is tested from Gitea and from plain Git, not from GitHub or GitLab: that would need a foreign server.
- The load test is short and runs on one computer together with the server. It says nothing about capacity.
- The affected tests are found through imports. A dependency through the state of the server is not seen.

---

Built with Claude Code; scope, review and decisions are mine. Not affiliated with the Gitea project.
