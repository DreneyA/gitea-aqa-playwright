import { after, describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import { noHiddenBans } from './no-hidden-bans.ts';

Object.assign(RuleTester, { describe, it, afterAll: after });

new RuleTester().run('no-hidden-bans', noHiddenBans, {
  valid: [
    'page.getByRole("button").click()',
    'button.click({ force: false })',
    'button.click({ timeout: 100 })',
    // Reads an option, does not set it.
    'const { force } = options',
    // Playwright's own limit for one test.
    'test.setTimeout(60_000)',
    'expect.poll(() => deliveries()).toHaveLength(2)',
    'locator.evaluate((element) => element.textContent)',
    'frame.contentFrame().getByRole("button")',
  ],
  invalid: [
    { code: 'button.click({ force: true })', errors: [{ messageId: 'force' }] },
    {
      code: 'const options = { force: true }; button.click(options)',
      errors: [{ messageId: 'force' }],
    },
    { code: 'button.click({ "force": true })', errors: [{ messageId: 'force' }] },
    { code: 'button.click({ force })', errors: [{ messageId: 'force' }] },
    { code: 'page.frameLocator(".frame")', errors: [{ messageId: 'selector' }] },
    { code: 'page["frameLocator"](".frame")', errors: [{ messageId: 'selector' }] },
    { code: 'page.dragAndDrop(".a", ".b")', errors: [{ messageId: 'selector' }] },
    {
      code: 'page.evaluate(() => document.querySelector(".a"))',
      errors: [{ messageId: 'selector', data: { name: 'querySelector' } }],
    },
    {
      code: 'page.evaluate(() => document.getElementById("a"))',
      errors: [{ messageId: 'selector' }],
    },
    {
      code: 'page.evaluate(() => document.evaluate("//a", document))',
      errors: [{ messageId: 'selector', data: { name: 'evaluate' } }],
    },
    { code: 'new Promise((done) => setTimeout(done, 100))', errors: [{ messageId: 'sleep' }] },
    { code: 'timers.setTimeout(100)', errors: [{ messageId: 'sleep' }] },
    { code: 'globalThis.setTimeout(done, 100)', errors: [{ messageId: 'sleep' }] },
  ],
});
