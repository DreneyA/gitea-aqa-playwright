# Findings

Defects found in Gitea 29.0.0 (`docker.gitea.com/gitea:29.0.0`, PostgreSQL 18) by this project, all on the
local stand. Causes are quoted from the `v29.0.0` source tag.

An automated finding has a test marked with `test.fail`. The assertion states the correct behaviour. When
Gitea fixes the defect, the test starts to pass, Playwright reports "Expected to fail, but passed", and the
mark has to be removed. `test.fail` is called right before that assertion, so a broken preparation step
still fails the test.

Reported upstream so far: F-02, F-13 and F-15. F-02 and F-13 were also seen in the development version
`30.0.0+dev-26-gb45fa97e9d`. The others are not reported yet. A suspected vulnerability would not appear here, see
the [test strategy](test-strategy.md#5-observations-to-confirm).

| Id            | Defect                                                                      | Severity | Test                                              |
| ------------- | --------------------------------------------------------------------------- | -------- | ------------------------------------------------- |
| [F-01](#f-01) | Deleting an organization that has repositories returns `500`                | Medium   | `tests/api/integrity/deletion.spec.ts`            |
| [F-02](#f-02) | Deleting an issue leaves wrong counters on its labels                       | Medium   | `tests/api/integrity/counters.spec.ts`            |
| [F-03](#f-03) | Deleting an organization leaves rows in three tables                        | Low      | `tests/api/integrity/deletion.spec.ts`            |
| [F-04](#f-04) | Deleting a fork together with its source ends in a deadlock                 | Medium   | `tests/api/concurrency/parallel-requests.spec.ts` |
| [F-05](#f-05) | The activity feed crashes while a repository is being deleted               | Low      | Not automated, needs exact timing                 |
| [F-06](#f-06) | Issues created while their repository is being deleted stay in the database | Low      | Not automated, it would leave broken rows         |
| [F-07](#f-07) | The second of two parallel merges gets `500` instead of a reason            | Low      | `tests/api/concurrency/parallel-requests.spec.ts` |
| [F-08](#f-08) | A repository name taken at the same moment gives `500` instead of `409`     | Low      | `tests/api/concurrency/parallel-requests.spec.ts` |
| [F-09](#f-09) | A migration with a rejected token gives `500` instead of a reason           | Low      | `tests/api/migration/migration.spec.ts`           |
| [F-10](#f-10) | A review does not update the comment counter of its pull request            | Low      | `tests/api/integrity/counters.spec.ts`            |
| [F-11](#f-11) | A file name of more than 255 characters gives `500`                         | Low      | `tests/api/files/attachments.spec.ts`             |
| [F-12](#f-12) | A file path outside the repository gives `500`                              | Low      | `tests/api/files/repository-files.spec.ts`        |
| [F-13](#f-13) | A migrated approval loses its commit and no longer looks outdated           | Medium   | `tests/api/migration/migration.spec.ts`           |
| [F-14](#f-14) | A menu item is torn in two when the page arrives in parts                   | Low      | `tests/ui/journeys/repositories.spec.ts`          |
| [F-15](#f-15) | A migrated milestone without a due date gets the year 9999                  | Low      | `tests/api/migration/migration.spec.ts`           |

## F-01

**Deleting an organization that still has repositories returns `500` with an empty message.**

1. Create an organization and a repository in it.
2. `DELETE /api/v1/orgs/{org}` as its owner.

- Expected: a `4xx` that explains the reason. Deleting a user in the same situation
  (`DELETE /admin/users/{username}`) returns `422`.
- Actual: `500` and an empty `message`. The log has `user still has ownership of repositories`.
- Impact: a client cannot tell a rule from an outage, and may retry. Monitoring counts a server error.
- Cause: `org.Delete` in `routers/api/v1/org/org.go` passes every error to `ctx.APIErrorInternal`.

## F-02

**Deleting an issue does not update the counters of its labels.**

Reported as [go-gitea/gitea#41365](https://github.com/go-gitea/gitea/issues/41365).

1. Create a label and three issues with it.
2. Delete the three issues.
3. Open the labels page of the repository.

- Expected: 0 open issues. Milestone counters behave this way.
- Actual: the page shows "3 open issues/pull requests". In the database `label.num_issues` is still 3.
- Impact: wrong numbers on the page, and sorting by the number of issues uses them. The next change of this
  label on any issue corrects the counter. The `check_repo_stats` cron task contains the same correction.
- Cause: `deleteIssue` in `services/issue/issue.go` removes the `issue_label` rows and updates the repository
  and milestone counters, but not the label counters.

## F-03

**Deleting an organization leaves its labels, webhooks and Actions variables in the database.**

1. Create an organization with a label, a webhook and an Actions variable.
2. `DELETE /api/v1/orgs/{org}`, response `204`.
3. Look for rows with the id of the organization in `org_id` or `owner_id`.

- Expected: none.
- Actual: rows stay in `label`, `webhook` and `action_variable`.
- Impact: rows that nobody can see or delete through the product, including the webhook settings.
  Ids are not reused, so another organization does not inherit them.
- Cause: the list of tables in `deleteOrganization` (`services/org/org.go`) does not contain these three.
  There are no foreign keys that would catch it.

## F-04

**Deleting a fork and its source at the same time returns `500` for one of the two requests.**

1. Create a repository and fork it.
2. Send `DELETE` for both in parallel.

- Expected: both are deleted, or one gets a status that invites a retry.
- Actual: 174 of 174 attempts on a local machine gave one `204` and one `500`. The log has
  `reset 'fork_id' and 'is_fork': pq: deadlock detected (40P01)`. Forks of one source that are deleted together also
  block each other: `decrease fork count: pq: deadlock detected`.
- How often: it depends on the timing. With one fork the race is missed when the requests arrive 20 to 35 ms apart, and
  one CI run missed it six times in a row. The test therefore deletes three forks and their source, three times.
- Impact: a cleanup script or two users hit a server error. The transaction is rolled back and a repeated
  request succeeds.
- Found by the parallel cleanup of these tests. The cleanup now deletes repositories one at a time.

## F-05

**The activity feed of a user returns `500` if one of their repositories is deleted during the request.**

- Seen once in 690 test runs, when parallel tests deleted repositories of the user whose feed was read.
- Expected: a feed without the deleted repository.
- Actual: `500 Internal Server Error` in plain text instead of JSON. The log has
  `GET /api/v1/users/{username}/activities/feeds … panic … nil pointer dereference`.
- Impact: one failed read. The server recovers, and the next request works.
- Cause: `LoadRepositories` in `models/activities/action_list.go` runs after the actions are read and leaves
  `action.Repo` empty when the repository is gone. `ToActivity` in `services/convert/activity.go` uses it
  without a check.

## F-06

**An issue created while its repository is being deleted stays in the database without a repository.**

1. Create a repository.
2. In parallel, send `DELETE` for it and create several issues in it.
3. Look for rows in `issue` whose `repo_id` does not exist.

- Expected: the issue is refused, or deleted together with the repository.
- Actual: 29 of 45 rounds left at least one such issue, although the client got `201`. Some of the other
  requests got `500`.
- Impact: rows that nobody can open or delete through the product.
  `gitea doctor check --run check-db-consistency --fix` removes them.
- Rare consequence: for 1 of 67 such issues the `issue_indexer` queue kept failing with
  `repository does not exist` and retried about once a second. It did so 789 times in 12 minutes, until the
  stand was removed. A targeted attempt to repeat this part did not succeed. Search stayed fast meanwhile.
- Cause: issue creation does not check inside its transaction that the repository still exists, and there is
  no foreign key to refuse the row. The indexer returns an issue that it cannot load to the queue without a
  limit of attempts (`modules/indexer/issues/indexer.go`).

- Not automated: every run would leave rows that no request can remove.

## F-07

**Two parallel merges of one pull request: one gets `200`, the other `500` with an empty message.**

1. Open a pull request without conflicts.
2. Send two `POST /repos/{owner}/{repo}/pulls/{index}/merge` in parallel.

- Expected: `405 The PR is already merged`, the answer to a merge that is sent a moment later.
- Actual: `200` and `500` in 24 of 24 attempts, also with three requests on a busy server (30 of 30). The log has `PullRequest[n] already merged`.
- Data stays correct: one merge commit, one state in the database, right counters. A separate test checks it.
- Impact: a merge bot takes a merged pull request for a server error, and monitoring counts one.
- Cause: `MarkAsMerged` in `services/pull/merge.go` returns a plain `fmt.Errorf` instead of `ErrHasMerged`.
  `writeMergeError` in `routers/api/v1/repo/pull.go` does not recognise it.

## F-08

**Two parallel requests for a repository with the same name: one gets `201`, the other `500` with an empty
message.**

- Expected: `409`, the answer when the name was taken earlier.
- Actual: `500` in 40 of 40 attempts on an idle server and in 30 of 40 on a busy one. In the other 10 the
  first request was finished in time, and the second got `409`. The test therefore repeats the race ten times.
- Data stays correct: one repository is created.
- Impact: a script that creates repositories cannot tell a taken name from an outage.
- Cause: `services/repository/create.go` looks for the name first and inserts the row later. In between the
  other request inserts it, and the database refuses the second row
  (`violates unique constraint "UQE_repository_s"`). This error is not turned into `ErrRepoAlreadyExist`.

## F-09

**A migration from Gitea with a rejected token returns `500` with an empty message.**

1. `POST /repos/migrate` with `service: gitea`, a private source and a wrong or expired `auth_token`.

- Expected: `422` with "Authentication failed", as for a plain Git source and for GitHub.
- Actual: `500` and an empty `message`. The log has `invalid username, password or token`.
- The same happens if the token lacks a scope or the source does not exist. These two take about 9 seconds,
  because Gitea repeats the request three times.
- Impact: the user cannot tell an expired token from an outage. A plain retry then fails with `409`, see the
  observation about failed migrations.
- Cause: `IsAuthenticationError` in `services/migrations/error.go` knows the errors of Git, GitHub and
  Bitbucket Server, but not those of the Gitea client.

## F-10

**Submitting a review does not update the comment counter of the pull request.**

1. Open a pull request and submit a review with a text.
2. Read `comments` of the pull request, or look at the list of pull requests.
3. Add a normal comment and look again.

- Expected: 1, then 2. Gitea counts reviews as part of the conversation.
- Actual: 0, then 2. The first comment after the review corrects the number.
- Impact: a reviewed pull request looks as if nobody had answered, also when the list is sorted by comments.
- Cause: `ConversationCountedCommentType` in `models/issues/comment.go` includes reviews, but the `switch` in
  the same file recalculates the counter for normal and code comments only.
- Found by the migration tests: the copy had a different counter than its source, because a migration
  recalculates everything.

## F-11

**Attaching a file whose name is longer than 255 characters returns `500` with an empty message.**

- Expected: a `4xx` with a reason. A forbidden type (`422`) and a file that is too large (`413`) are handled.
- Actual: 255 characters are accepted, 256 give `500`. The log has
  `value too long for type character varying(255)`.
- Impact: the user does not learn what is wrong with the file.
- Cause: nothing checks the length before the row is written. `CreateIssueAttachment` in
  `routers/api/v1/repo/issue_attachment.go` passes the database error to `ctx.APIErrorInternal`.

## F-12

**Creating a file with a path outside the repository returns `500` with an empty message.**

1. `POST /repos/{owner}/{repo}/contents/..%2Foutside.txt`. An absolute path (`%2Fabsolute.txt`) does the same.

- Expected: `422`, as for `.git/config`.
- Actual: `500`. The log has `fatal: … '../outside.txt' is outside repository`.
- Nothing is written: Git itself refuses the path.
- Impact: a wrong path in a script looks like an outage.
- Cause: `handleChangeRepoFilesError` in `routers/api/v1/repo/file.go` does not know the error of
  `git ls-files`, which is the first to notice the path.

## F-13

**A migration drops the commit of a review, and an outdated approval looks current in the copy.**

Reported as [go-gitea/gitea#41366](https://github.com/go-gitea/gitea/issues/41366).

1. Approve a pull request, then push another commit to it. The approval is now `stale`.
2. Migrate the repository from Gitea to Gitea with its pull requests.
3. Compare `GET /repos/{owner}/{repo}/pulls/{index}/reviews` of both repositories.

- Expected: the same `commit_id` and `stale: true`.
- Actual: `commit_id` is empty and `stale` is `false`. The text, the state and the reviewer are correct.
- Impact: the copy shows an approval for code that the reviewer has not seen, and nothing tells which version
  was approved. Branch protection does not count the migrated approval, so it does not open a way to merge.
- Cause: the commit is downloaded, but `CreateReviews` in `services/migrations/gitea_uploader.go` does not write
  it to the new review. The `stale` mark is not downloaded at all.

## F-14

**A menu item is torn in two when the page arrives in parts.**

1. Open a repository as its owner, on a connection where the page arrives in two parts.
2. The border between the parts is inside the word "Settings" of the menu.

- Expected: the menu shows `Settings`.
- Actual: the menu shows `Set tings`, on the screen and as the accessible name of the link. It stays so until the page
  is loaded again.
- Impact: the text looks broken, and a screen reader or a script does not find the item by its name. The link works.
- Cause: `init()` in `web_src/js/webcomponents/overflow-menu.ts` wraps the text of each item as soon as the list of
  items is in the document. The browser may still be reading the list. Text that comes later stays outside the wrapper.
- How it was found: a test of access rights failed once in many full runs. Its screenshot showed the torn word. The
  test for this defect gives the parser the same page in two parts, so it does not depend on luck.

## F-15

**A migration gives a milestone without a due date the date 1 January 9999.**

Reported as [go-gitea/gitea#41377](https://github.com/go-gitea/gitea/issues/41377).

1. Create a milestone without a due date.
2. Migrate the repository from Gitea to Gitea with its milestones.
3. Open the milestones page of the copy.

- Expected: "No due date", as in the source.
- Actual: the page shows "Jan 1, 9999", and the API returns `due_on: 9999-01-01T00:00:00Z`.
- Impact: a date that nobody set. A client that looks for milestones without a date does not find it.
- Cause: `CreateMilestones` in `services/migrations/gitea_uploader.go` still writes the year 9999 for "no date". The
  rest of Gitea has used zero since go-gitea/gitea pull request 32339. Its correction of old rows starts at 1 December
  9999, so it does not reach the 1 January of earlier migrations.
- How it was found: `npm run test:faults` showed that the comparison of a migration did not notice a wrong state of a
  closed milestone. The second milestone that was added for it had no due date.

## Observations

Not counted as defects, because the intent is not clear from the documentation.

- **Locking an issue needs admin rights in the API but only write access in the UI.** The API answers a
  writer with `403`, because the route has an admin check. The handler itself checks for write access, and
  the web page lets the writer lock the issue. The access matrix keeps the actual `403`.
- **A member of an organization gets `403` for a private team, an outsider gets `404`.** The member can learn
  that a team id exists, but not its name.
- **A failed migration leaves an empty repository.** It blocks a retry under the same name with `409` until it is
  deleted. This is on purpose: a comment in `Rollback` (`services/migrations/gitea_uploader.go`) says that the
  repository is kept to show the error message on its page. Through the API nobody sees that page. A test
  checks that the name can be used again after a delete.
- **A migration between two Gitea servers does not copy files attached to issues.** Files of a release are
  copied. Links in the text still lead to the source.
- **Gitea checks the extension of an attachment or its content, not whether they match.** A program renamed to
  `photo.png` is accepted. It is served as `application/octet-stream` without type guessing and in a sandbox,
  so a browser neither shows nor runs it.
- **The name of a downloaded file keeps characters that reverse text.** `photo<U+202E>gnp.txt` can look like
  `phototxt.png`. `Content-Disposition` replaces the character in `filename` but keeps it in `filename*`, which
  browsers prefer. The response is safe. What the user sees when saving the file is up to the browser.
- **The list of issues runs several SQL statements for each issue.** A page with one issue costs about 38 statements,
  a page with 50 about 770: labels, projects, assignees and attachments are read for each issue separately. In the
  load test with 20 requests per second to each of three endpoints, PostgreSQL used about 13 processor cores. The answers stay
  correct. Counted with `xact_commit` in `pg_stat_database`, so the numbers are approximate.
- **A failed webhook delivery is not repeated.** The owner sees it on the settings page and can send it again.
