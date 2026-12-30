import { AxeBuilder } from '@axe-core/playwright';
import { test, type Page } from '../../../src/fixtures/index.ts';
import { baseline } from './baseline.ts';
import type { PageName } from './pages.ts';

type ElementsPerRule = Readonly<Record<string, number>>;

/** Runs axe with the rules of WCAG 2.1 A and AA. The details are attached to the report. */
export async function violations(page: Page): Promise<ElementsPerRule> {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  await test.info().attach('axe-violations', {
    body: JSON.stringify(result.violations, null, 2),
    contentType: 'application/json',
  });
  return Object.fromEntries(result.violations.map(({ id, nodes }) => [id, nodes.length]));
}

export function knownViolations(name: PageName): ElementsPerRule {
  return Object.fromEntries(
    Object.entries(baseline).flatMap(([rule, { elements }]) =>
      elements[name] ? [[rule, elements[name]]] : [],
    ),
  );
}
