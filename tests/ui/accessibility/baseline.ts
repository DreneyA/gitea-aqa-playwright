import type { PageName } from './pages.ts';

interface KnownViolation {
  readonly reason: string;
  /** How many elements break the rule on each page. */
  readonly elements: Partial<Record<PageName, number>>;
}

/**
 * Violations of WCAG 2.1 A and AA in Gitea 29.0.0, by axe rule. They belong to the product and cannot
 * be fixed here. The numbers are exact: one more element is a new violation, one less means that the
 * baseline is outdated. Both fail the test.
 */
export const baseline: Readonly<Record<string, KnownViolation>> = {
  'aria-allowed-attr': {
    reason:
      'Toolbar buttons carry a state that a plain button cannot have, for example aria-checked on the switch to a monospace font.',
    elements: { 'new issue': 1, issue: 1, 'pull request': 1, 'pull request files': 1 },
  },
  'aria-input-field-name': {
    reason:
      'Dropdowns that Gitea turns into a combobox get no accessible name, for example the owner of a new repository.',
    elements: { 'new repository': 3, 'repository settings': 7 },
  },
  'aria-prohibited-attr': {
    reason:
      'The bar with added and deleted lines is a span without a role, so its aria-label is not allowed.',
    elements: { 'pull request': 1, 'pull request files': 2 },
  },
  'aria-required-children': {
    reason:
      'A dropdown gets role="menu" on its closed button. The items appear only after it opens. The footer alone adds two on every page.',
    elements: {
      'sign in': 2,
      'sign up': 2,
      dashboard: 3,
      explore: 2,
      'new repository': 2,
      repository: 3,
      'repository settings': 2,
      'issue list': 4,
      'new issue': 5,
      issue: 5,
      'pull request': 6,
      'pull request files': 2,
    },
  },
  'button-name': {
    reason:
      'Icon buttons have only a tooltip or nothing, for example "copy" and the due date form.',
    elements: { 'new issue': 1, issue: 4, 'pull request': 4, 'pull request files': 2 },
  },
  'color-contrast': {
    reason:
      'The default light theme: links and primary buttons have 3.98:1 (#4183c4 with white), help texts 3.93:1 and disabled fields about 1.9:1. The norm is 4.5:1.',
    elements: {
      'sign in': 6,
      'sign up': 5,
      dashboard: 6,
      explore: 5,
      'new repository': 13,
      repository: 4,
      'repository settings': 38,
      'issue list': 7,
      'new issue': 4,
      issue: 6,
      'pull request': 8,
      'pull request files': 10,
    },
  },
  label: {
    reason: 'The search input inside a dropdown has no label.',
    elements: { 'new repository': 4, 'repository settings': 1, issue: 1, 'pull request': 1 },
  },
  'label-content-name-mismatch': {
    reason: 'Watch, Star and Fork show a counter that their accessible name leaves out.',
    elements: {
      repository: 3,
      'repository settings': 3,
      'issue list': 3,
      'new issue': 3,
      issue: 3,
      'pull request': 3,
      'pull request files': 3,
    },
  },
  'link-in-text-block': {
    reason: 'The link in a help text differs from the text only by colour.',
    elements: { 'new repository': 1 },
  },
  'link-name': {
    reason: 'The link around an avatar and the anchor of a heading have no text.',
    elements: { repository: 2, issue: 2, 'pull request': 3, 'pull request files': 1 },
  },
};
