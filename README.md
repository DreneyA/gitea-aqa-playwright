# gitea-aqa-playwright

Test automation for a self-hosted [Gitea](https://about.gitea.com) 29.0.0: API, UI and data integrity
checks on Playwright and TypeScript.

**Status: work in progress.** The framework, 3 API tests and 3 UI tests are in place. Coverage of access
control, privacy and contracts comes next. The plan and the reasons behind it are in the
[test strategy](docs/test-strategy.md).

## Run it

You need Docker with Compose, and Node.js 24 to 26.

```sh
npm ci && npm run e2e
```

The command generates secrets, starts Gitea and PostgreSQL, creates the role accounts, installs Chromium
and runs all tests. `npm run stand:down` removes the stand and its data.

| Command                              | Purpose                                     |
| ------------------------------------ | ------------------------------------------- |
| `npm test`                           | All tests against the running stand         |
| `npm run test:smoke`                 | Tests tagged `@smoke`                       |
| `npm run typecheck` / `npm run lint` | Static checks                               |
| `npm run test:unit`                  | Tests of the framework itself               |
| `npm run gen:api`                    | Regenerate API types from the running Gitea |

The tests create and delete data, so they refuse to run against anything but the local stand.

---

Built with Claude Code; scope, review and decisions are mine. Not affiliated with the Gitea project.
