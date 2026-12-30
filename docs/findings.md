# Findings

Defects found in Gitea 29.0.0 (`docker.gitea.com/gitea:29.0.0`, PostgreSQL 18) by this project, all on the
local stand. Causes are quoted from the `v29.0.0` source tag.

An automated finding has a test marked with `test.fail`. The assertion states the correct behaviour. When
Gitea fixes the defect, the test starts to pass, Playwright reports "Expected to fail, but passed", and the
mark has to be removed. `test.fail` is called right before that assertion, so a broken preparation step
still fails the test.

Not reported upstream yet. A suspected vulnerability would not appear here, see the
[test strategy](test-strategy.md#5-observations-to-confirm).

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
- Actual: 174 of 174 measured attempts gave one `204` and one `500`. In one busy test run both were deleted,
  so the test repeats the race three times. The log has
  `reset 'fork_id' and 'is_fork': pq: deadlock detected (40P01)`.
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

## Observations

Not counted as defects, because the intent is not clear from the documentation.

- **Locking an issue needs admin rights in the API but only write access in the UI.** The API answers a
  writer with `403`, because the route has an admin check. The handler itself checks for write access, and
  the web page lets the writer lock the issue. The access matrix keeps the actual `403`.
- **A member of an organization gets `403` for a private team, an outsider gets `404`.** The member can learn
  that a team id exists, but not its name.
