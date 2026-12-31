# Test strategy

Target: Gitea 29.0.0 with PostgreSQL 18.7, started locally from [`compose.yaml`](../compose.yaml).
Status: all planned areas are covered, current numbers are in the [README](../README.md#coverage). Numbers marked
"target" were the plan, not results.

Facts below were checked on 2026-12-29 against the running instance, its `/openapi3.v1.json`, the live
database schema and the `v29.0.0` source tag.

## 1. What can go wrong, and what we test first

Gitea stores private source code and decides who may change it. The worst failures are silent: a wrong
person reads or writes something and nobody sees an error. That sets the order.

| #   | Risk                                                                         | Impact                    | Priority | Main layer              |
| --- | ---------------------------------------------------------------------------- | ------------------------- | -------- | ----------------------- |
| R1  | A role can do more than it should                                            | Unauthorised code change  | P0       | API, data-driven matrix |
| R2  | Private data leaks through direct access, lists, search or error text        | Confidentiality loss      | P0       | API                     |
| R3  | Data is inconsistent after an operation (permissions, counters, orphan rows) | Slow, hidden corruption   | P0       | API + SQL               |
| R4  | Merge or branch protection can be bypassed, or breaks under concurrency      | Unreviewed code in `main` | P0       | API + UI                |
| R5  | A malicious upload runs in another user's browser                            | Account takeover          | P1       | API + UI                |
| R6  | A migration loses data or leaves a partial result                            | Data loss                 | P1       | API + SQL               |
| R7  | Webhooks are lost, unsigned, or reach an internal host                       | Broken integrations, SSRF | P1       | API + receiver          |
| R8  | The API response differs from its published contract                         | Broken clients            | P1       | API + schema            |
| R9  | A core user journey is broken in the browser                                 | Users are blocked         | P1       | UI                      |
| R10 | Pages are unusable with assistive technology                                 | Users are excluded        | P2       | UI + axe                |
| R11 | Response time regresses                                                      | Slow product              | P2       | k6                      |

## 2. Test layers

A check goes to the lowest layer that can prove it.

- **API** (target about 120): permissions, privacy, contract, validation, integrations. Fast and precise.
- **SQL** (inside API and UI tests): only what the API cannot show, such as stored rights or
  rows left after a delete. Never used to prepare data.
- **UI** (target about 50): user journeys and behaviour that exists only in the browser. The role matrix is
  not repeated in the UI.
- **k6**: smoke and a short load on 3 endpoints, with thresholds taken from a measured baseline.

The targets are a guide. A test that adds no new risk coverage is not written.

## 3. Facts that shape the design

### Permissions

- An outsider and an anonymous user get `404 not found` for a private repository. The body is identical to
  the one for a repository that does not exist. Members without enough rights get `403`. Tests assert the
  difference, because a `403` for an outsider would confirm that the repository exists.
- **Scope trap.** `GET /admin/users` with a normal token returns `403` because of the _token scope_, not the
  _role_. A role test written that way passes even if the role check is broken. A non-admin can create a
  token with `write:admin` and still gets `403 user should be the site admin`. Role tests therefore always
  use a token whose scope is sufficient, and scopes get their own tests. The API client enforces this: a
  `403` caused by the scope is thrown as an error and never reaches an assertion.
- A token cannot create another token (`401 auth required`). The seed uses basic auth for that step only.
- The `access` table holds collaborators and teams with one overall permission. A team with rights per unit
  has no rows there: its rights come from `team_user`, `team_repo` and `team_unit`. The integrity tests
  query both.
- Membership in an organization is hidden from outsiders by default. A test that looks for a private
  organization in a profile passes for the wrong reason unless the membership is made public first.
- Tokens in the query string are disabled by default in 29.0.0.

### Contract

- The document is OpenAPI 3.0.3: 387 paths, 614 operations, 270 schemas.
- Errors are described only as `default`. The document cannot confirm that `403` or `404` is correct, so
  expected statuses live in the RBAC table and not in the schema check.
- Only 49 of 270 schemas declare `required`, and none allow `null`. Real responses contain `null` (for
  example `milestone`, `assignee`, `closed_at`) and an undocumented `username` field in `User`.
- Consequence: a plain ajv check is both too strict (`null`) and too weak (missing or extra fields pass).
  We reject undocumented fields and keep an exact list of known differences for each endpoint, explained in
  [contract deviations](contract-deviations.md). Anything else fails.

### Database

- 121 tables and **no foreign keys**. Referential integrity depends only on application code, which is why
  orphan checks after a delete are worth having.
- `src/db` connects as a role with `pg_read_all_data` only. A write fails with `permission denied` even if
  the session turns read-only mode off.

### Outgoing requests

- 29.0.0 replaced the old host lists (`ALLOWED_HOST_LIST`, `ALLOW_LOCALNETWORKS`) with `[egress]` rules.
- In the default `lax` mode, a rule with only `DOMAINS` never matches a private address, and Gitea reports
  it only as a log warning. `RESOLVE_CIDRS` is required.
- The stand allows one host and one port per scope. Checked: the receiver on port 8080 is reached, another
  host and another port are not.
- Gitea uses port 3300 both inside and outside the container. `ROOT_URL` is then valid for the browser and
  for Gitea itself, which a migration from the instance to itself needs.

### UI

- `data-testid` does not exist in 29.0.0: 0 occurrences on 17 pages. Locators rely on `getByRole` and
  `getByLabel`. They were tried on sign-in, repository and issue creation, collaborators, teams, branch
  protection and PR review, and each target control was reachable.
- Some icon-only controls have no accessible name. If a test needs one, it is scoped through a named parent.
  An exception to the locator rule needs an inline ESLint disable with a reason.
- axe reports WCAG A/AA violations on every page checked, so the suite works against a
  [baseline](../tests/ui/accessibility/baseline.ts). It stores the exact number of elements per rule and page,
  with a reason per rule. A new violation fails the test, and so does an entry that is no longer true. Known
  gap: a fixed element and a new broken one of the same rule on the same page cancel each other out.
- Automated rules find only a part of accessibility problems. Keyboard use and screen readers are not tested.
- Pop-up messages have no role. Tests look for their text in the document.
- Gitea warns about a lost update: the second person who saves an issue text gets an error and does not
  overwrite the first.

### Races

- A race test asserts what must hold for any order of requests: one effect, correct counters, a clear answer
  for the loser. It does not assert who wins.
- A race does not happen every time. Tests of known race defects repeat it, otherwise a lucky run would look
  like a fix.

### Migration

- The local Gitea migrates from itself: the source belongs to one user, the copy to another. The copy is compared
  with the source field by field, and its counters with its rows.
- A migration through the Gitea API needs a token with exactly `read:repository` and `read:issue`.
- Without a token, a private source and a missing one give the same answer.

### Webhooks

- The receiver in `compose.yaml` stores the raw request, because the signature covers the exact bytes. The query
  of the webhook address tells it how to answer, so a test sets up an error, a delay or a redirect without shared
  state.
- The API does not show deliveries. Their result is read from the `hook_task` table.
- Gitea follows redirects and applies the `[egress]` rules to the new address too.
- The stand sets a delivery timeout of 2 seconds instead of 5.

### Files

- An uploaded file is dangerous only when a browser opens it on the address of Gitea. API tests check the headers,
  and one UI test opens an SVG whose script tries to use the session of the reader.
- Gitea does not unpack uploaded archives. The tests check that a hostile archive comes back unchanged.

### Load

- The rate is below the point where requests start to wait for each other. Above it, p95 shows the length of the queue
  and not the speed of the endpoint. 20 requests per second to each endpoint were too many, 5 give stable results.
- The baseline has three runs, and the limit is about twice the slowest. The conditions are stored next to the
  numbers in [`perf/baseline.json`](../perf/baseline.json). On another machine it has to be measured again.
- k6 shares the network of the Gitea container, so the network of Docker is not measured.
- Each answer is checked for the prepared data. The first 5 seconds only fill caches and are not measured.

## 4. Test data and isolation

- Role accounts (site admin, owner, writer, reader, outsider) are created once by the seed. Anonymous has no
  account.
- Each test creates its own repository or organization through the API with a unique name. A test that changes
  an account creates a throwaway user.
- Lists and feeds of a shared role account change while parallel tests run, so tests of lists use a throwaway
  user.
- Tests never assert global totals. In lists and search they look for their own unique names.
- Cleanup runs in fixture teardown, which also runs after a failed test. A final sweep by run prefix covers
  a crashed worker, including its tokens.
- Gitea preselects the last used visibility in the new repository form, which would make a UI test depend on
  test order. The stand sets `DEFAULT_PRIVATE: public`.
- Traces are CI artifacts. Passwords never pass through Playwright's traced requests, and sign-in runs
  without a trace. Traces do contain access tokens and session cookies. They are valid only on a stand that
  is destroyed with the CI job.
- The base URL guard accepts only `localhost`, `127.0.0.1`, `[::1]` and the compose host. Anything else stops
  the run before the first request.

## 5. Observations to confirm

An oddity seen during exploration becomes a [finding](findings.md) only after it is reproduced and its cause is
known. None is open now.

A suspected vulnerability is never committed here. It is reported privately under Gitea's
[SECURITY.md](https://github.com/go-gitea/gitea/blob/v29.0.0/SECURITY.md).

## 6. What we do not test, and why

| Out of scope                                        | Reason                                                                                          |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Git internals, rendering of every markup format     | Covered by upstream unit tests, low value from outside                                          |
| Actions, packages, LFS, wiki, projects, merge queue | Large separate products. Depth in access control is worth more than thin coverage of everything |
| SSH access                                          | Needs its own key and transport setup. Permissions are checked over HTTP                        |
| LDAP, OAuth, SMTP, passkeys                         | External identity systems would test our mocks rather than Gitea                                |
| MySQL, MSSQL, SQLite                                | One database keeps SQL checks precise                                                           |
| Upgrade between Gitea versions                      | Needs a data set per version. Valuable, but a separate project                                  |
| Full regression in Firefox and WebKit               | They run `@smoke` only. Most risks here are on the server                                       |
| Stress and capacity testing                         | A laptop or CI runner gives no meaningful capacity numbers                                      |
| Any server other than the local stand               | Not ours to test                                                                                |

## 7. Quality gate

- Zero failures. A flaky test is reported separately and does not count as a pass.
- New tests pass with `--repeat-each=5 --retries=0`.
- Each group is shown to fail when the expectation or the permission is changed.
- `npm run test:faults` repeats this for the main risks: it builds a defect into the local database and names the tests
  that must notice it. A trigger stands in for a bug in Gitea, because Gitea itself is a pinned image and is not
  rebuilt here. It cannot imitate a defect that never reaches the database.
- A confirmed product defect uses `test.fail` with a link to `docs/findings.md`. Assertions are not weakened.

## 8. Repository structure

```text
compose.yaml            Stand: Gitea, PostgreSQL, webhook receiver
docker/webhook-receiver/ Records the webhooks that Gitea sends
docker/postgres/        Read-only database role
.github/                CI workflows and the shared setup action
CLAUDE.md, .claude/     Rules, skills and hooks for the AI agent
scripts/                Environment setup, seed, affected tests, load test
src/config/             Environment validation and the base URL guard
src/api/                Typed client and generated OpenAPI types
src/db/                 SELECT-only queries
src/builders/           Unique test data
src/fixtures/           Roles, API clients, data with cleanup
src/pages/              Page Objects and components, no assertions
tests/api/              rbac, privacy, contract, integrity, concurrency, migration, webhooks, files
tests/ui/               journeys, concurrency, accessibility, files
tests/visual/           Snapshots, compared in the Playwright container
perf/                   k6 scripts and the recorded baseline
faults/                 Defects that are built into the stand to check the tests
eslint-rules/           Custom rule for the project bans, with tests
docs/                   Strategy, findings, contract deviations
```

## 9. Tooling constraints

- TypeScript stays on 6.0.x. The latest is 7.1.2, but `typescript-eslint` 8.79.0 supports versions below 6.1.0.
- `openapi-typescript` 7.13.0 declares TypeScript 5 as its peer. It works with 6.0.3, so `package.json`
  overrides the peer. The generated file is committed, and CI fails if it differs from the running Gitea.
- Visual snapshots are made and compared only in the Playwright container, so fonts do not depend on the host.
  The container shares the network of Gitea: `localhost:3300` is the same address, and the base URL guard
  needs no exception. There are 3 snapshots, of parts of a page without unique names. k6 also runs in a
  container.
- CI runs on Node.js 24, the oldest supported version. The types come from the same version.
- Images are pinned by version and digest.
