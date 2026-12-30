---
name: new-ui-test
description: Adds a browser test to this project with Page Objects and accessible locators. Use it for a user journey, a rule that exists only in the browser, or an accessibility check of a page.
argument-hint: '[journey to cover]'
---

Add a UI test for: $ARGUMENTS

1. **Does it need a browser?** If the API shows the same risk, use the skill `new-api-test`: it is faster and more
   stable. A UI test is for what only the browser does.
2. **Look at the page.** Open it on the stand and read its accessibility tree
   (`await page.getByRole('main').ariaSnapshot()`). Take names of buttons and fields from there, do not guess them.
3. **Page Object** in `src/pages`, registered in `src/pages/app.ts`.
   - Public locators for what a test asserts, methods for what a person does. No assertions.
   - `getByRole`, `getByLabel`, `getByTestId`. An element without a role or a name is an accessibility problem:
     find the nearest named parent, and tell the user.
4. **Test** in `tests/ui`.
   - Prepare data through the API. Use the UI only for the step under test.
   - Who is signed in: `test.use({ role: 'writer' })`. A second person: `openAs('reader')`.
   - Assert what the person sees, then the result in the API or in PostgreSQL.
   - Add `@smoke` only to a main journey: it also runs in Firefox and WebKit, and in every pull request.
5. **Prove it.** Run the file with `--repeat-each=5 --retries=0`. Then break the expectation or the setup, see the
   test fail for the right reason, and change it back.
6. **Finish.** `npm run docs:update`. A new page also belongs in `tests/ui/accessibility/pages.ts`.
