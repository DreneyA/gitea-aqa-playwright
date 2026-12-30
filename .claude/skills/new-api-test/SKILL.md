---
name: new-api-test
description: Adds an API test to this project, from checking the real behavior of Gitea to proving that the test can fail. Use it to cover an endpoint, a permission, a leak or a check against the database.
argument-hint: '[behavior to cover]'
---

Add an API test for: $ARGUMENTS

1. **Look for it first.** Search `tests/api` and `docs/test-strategy.md`. A right that depends on the role is a row in
   `tests/api/rbac/matrix.ts`, not a new test.
2. **Get the facts.** Find the endpoint in `src/api/schema.gen.d.ts`. Call the running stand and write down the status
   and the body for the allowed case and for each refused one. Documentation and behavior differ? Tell the user
   before writing code.
3. **Write the test** in the folder of its area.
   - Import `test` and `expect` from `src/fixtures/index.ts`.
   - Data: `repositories.create()`, `users.create()`, `organizations.create()`. Never a fixed name.
   - Calls: `api.<role>.call()` when it must succeed, `send()` when the status is what you test.
   - A token with other scopes: `connect(account, scopes)`.
   - After a write, compare with PostgreSQL through `src/db/queries.ts`. After a refused write, check that nothing
     changed.
   - Privacy: look for the secret text in the whole answer, not in one field. First show that the owner does see it,
     otherwise the test also passes when the search is broken.
4. **Prove it.** Run `npx playwright test <file> --repeat-each=5 --retries=0`. Then change the expectation or the
   setup, see the test fail for the right reason, and change it back.
5. **Finish.** `npm run docs:update`, and update `docs/test-strategy.md` if a new risk is covered.

If the test fails because of Gitea, follow the skill `triage-failure`.
