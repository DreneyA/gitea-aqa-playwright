# Project rules

Test automation for a local Gitea 29.0.0: Playwright Test, TypeScript strict, PostgreSQL, Docker Compose.
Read [docs/test-strategy.md](docs/test-strategy.md) before adding an area, [docs/findings.md](docs/findings.md)
before reporting a defect.

## Commands

| Command                             | Use                                                 |
| ----------------------------------- | --------------------------------------------------- |
| `npm run stand:up`                  | Start and seed Gitea. Safe to repeat                |
| `npx playwright test <file>`        | Run one file. Add `--repeat-each=5` for a new test  |
| `npm run test:affected`             | Run the tests that the changes of the branch affect |
| `npm run typecheck && npm run lint` | Must be clean before a commit                       |
| `npm run test:unit`                 | Tests of the framework itself                       |
| `npm run docs:update`               | After adding a test: refresh the numbers in README  |

## Boundaries

- Test only the local stand. `src/config/local-target.ts` rejects any other host. Never weaken it.
- Facts about Gitea come from docs.gitea.com, the OpenAPI document or the running server. Do not guess a
  status code: call the endpoint and look.
- `src/db` only reads. Test data is created through the API. Only `npm run test:faults` changes the database: never run
  it together with other tests.
- Secrets are generated into `.env`. Never print, commit or hard-code them.
- Something that looks like a vulnerability in Gitea: stop and tell the user in the chat. Do not write it into
  a test, a document, a comment or a commit. It is reported privately, as Gitea's SECURITY.md asks.
- `git push`, a merge and anything else visible on GitHub needs a yes from the user.

## Rules for tests

ESLint enforces the first three. Do not switch a rule off without a reason next to it.

- Locators: `getByRole`, `getByLabel`, `getByTestId`. No CSS, no XPath, also not inside `evaluate()`.
- No fixed pauses, no `networkidle`, no `force`. Wait for a result: a web-first assertion or `expect.poll()`.
- No conditions in tests, no assertions in Page Objects.
- A test creates its own data with the factories and shares nothing. Fixtures clean up, also after a failure.
- Assert the exact status and the state after it. For a refused write, check that nothing changed.
- Never weaken an assertion to make a test green. A confirmed defect of Gitea gets
  `test.fail(true, 'docs/findings.md F-xx: …')` right before the failing assertion, and an entry in the document.
- A new test must be seen failing once: change the expectation or the setup, run, change it back.

## Where things live

- `src/api` typed client, `src/db` queries, `src/pages` Page Objects (`App` holds them all), `src/fixtures`,
  `src/builders` names and files, `src/config` environment and roles.
- `tests/api`, `tests/ui`, `tests/visual`. Unit tests (`*.test.ts`) stay next to their code.
- `src/api/schema.gen.d.ts` and the tables between `begin:` and `end:` in README are generated.
