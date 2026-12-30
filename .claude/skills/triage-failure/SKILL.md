---
name: triage-failure
description: Finds out why a test failed and whether the cause is the test, the stand or Gitea. Use it for a red or flaky test, locally or in CI.
argument-hint: '[test, file or link to a CI run]'
---

Find the cause of this failure: $ARGUMENTS

Do not change code before step 3.

1. **Collect.** Read the error and the trace (`npx playwright show-trace <trace.zip>`), and
   `docker compose logs gitea --since 10m`. For CI: `gh run view <id> --log-failed` and the artifact `html-report`.
2. **Reproduce.** Run the test alone, then with `--repeat-each=10 --retries=0`, then the whole file.
   - Fails always: a real difference between the expectation and Gitea.
   - Fails only with others: shared data, or a race.
   - Fails sometimes alone: the test does not wait for the right result, or Gitea itself has a race.
   - Fails only in CI: compare the environment first (`node scripts/playwright-container.mjs <file>` is close to it).
3. **Decide, with evidence.**
   - **Test:** fix the cause. A longer timeout or a retry is not a fix.
   - **Stand:** fix `compose.yaml` or the seed.
   - **Gitea:** repeat it without the framework (curl or the browser), and check the documentation and the known
     entries in `docs/findings.md`. Then add an entry and mark the test with `test.fail`. Keep the assertion as it is.
   - **Looks like a vulnerability:** stop. Tell the user in the chat and write it nowhere else.
4. **Prove the fix.** The test passes with `--repeat-each=10 --retries=0`, and still fails when the expectation is
   changed.
5. **Report:** cause, evidence, what was changed, what is still unknown.
