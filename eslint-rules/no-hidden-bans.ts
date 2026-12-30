// The bans of the architecture that eslint-plugin-playwright 2.12.3 does not see. It checks the usual form
// of a call; this rule checks the ways around it. See "Rules for tests" in CLAUDE.md.
import type { Rule } from 'eslint';

/** Playwright methods that take a selector as a string and have no locator form in the plugin. */
const selectorMethods = new Set(['frameLocator', 'dragAndDrop']);
/** DOM methods that bring raw selectors back inside page.evaluate(). */
const domMethods = new Set([
  'querySelector',
  'querySelectorAll',
  'getElementById',
  'getElementsByClassName',
  'getElementsByTagName',
]);

/** The name in `name`, `.name` and `['name']`. */
function nameOf(node: { type: string; name?: string; value?: unknown }): string | undefined {
  if (node.type === 'Identifier') return node.name;
  return typeof node.value === 'string' ? node.value : undefined;
}

export const noHiddenBans: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [],
    docs: { description: 'Disallow ways around the bans on force, raw selectors and sleeps' },
    messages: {
      force:
        'force skips the checks that a real user cannot skip. Wait for the state that is missing.',
      selector: '{{name}}() takes a raw selector. Use getByRole, getByLabel or getByTestId.',
      sleep:
        'A fixed pause is slow or flaky. Wait for a result: a web-first assertion or expect.poll().',
    },
  },
  create(context) {
    return {
      // Wherever the object is written: in the call, in a variable or in a helper.
      Property(node) {
        if (nameOf(node.key) !== 'force') return;
        // "{ force }" in a pattern reads a value, it does not set one.
        if (node.parent.type !== 'ObjectExpression') return;
        if (node.value.type === 'Literal' && node.value.value === false) return;
        context.report({ node, messageId: 'force' });
      },
      CallExpression(node) {
        const { callee } = node;
        if (callee.type === 'Identifier' && callee.name === 'setTimeout') {
          context.report({ node, messageId: 'sleep' });
        }
        if (callee.type !== 'MemberExpression') return;
        const name = nameOf(callee.property);
        if (name === undefined) return;
        if (name === 'setTimeout' && nameOf(callee.object) !== 'test') {
          context.report({ node, messageId: 'sleep' });
        }
        // document.evaluate() runs XPath. Playwright's evaluate() has other objects.
        const isXPath = name === 'evaluate' && nameOf(callee.object) === 'document';
        if (isXPath || selectorMethods.has(name) || domMethods.has(name)) {
          context.report({ node, messageId: 'selector', data: { name } });
        }
      },
    };
  },
};
