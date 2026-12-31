// Decides which test files a change can break. When it is not sure, it picks all of them.
import { posix } from 'node:path';

/** Path from the root of the project, with "/", and the text of the file. */
export type SourceFiles = ReadonlyMap<string, string>;

export interface Impact {
  /** Test files to run, sorted. */
  readonly specs: readonly string[];
  /** Why everything runs. Empty when the selection is exact. */
  readonly everythingBecause: readonly string[];
}

const pageIndex = 'src/pages/app.ts';
/** The fixtures that give an App, and the class itself. The paths of the API also have words like "issue". */
const usesApp = /\b(app|openAs|App)\b/;

/** Files that no browser or API test reads. Lint, typecheck and unit tests always run, and cover them. */
const withoutTests = [
  /^[^/]+\.md$/,
  /^LICENSE$/,
  /^docs\//,
  /^\.claude\//,
  /^\.github\//,
  /^\.(gitignore|gitattributes|prettierignore|prettierrc\.json)$/,
  /^eslint\.config\.mjs$/,
  /^eslint-rules\//,
  /^perf\//,
  /^faults\//,
  /^scripts\/(impact\/|affected-tests\.ts$|load-test\.ts$|run-faults\.ts$|update-docs\.ts$|ci-summary\.mjs$)/,
  /\.test\.ts$/,
];

const isSpec = (file: string): boolean => /^tests\/.+\.spec\.ts$/.test(file);

function importsOf(file: string, text: string): string[] {
  const paths = [...text.matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g)];
  return paths.map(([, path = '']) => posix.join(posix.dirname(file), path));
}

export function selectSpecs(changed: readonly string[], files: SourceFiles): Impact {
  const importers = new Map<string, string[]>();
  for (const [file, text] of files) {
    for (const target of importsOf(file, text)) {
      importers.set(target, [...(importers.get(target) ?? []), file]);
    }
  }

  function dependents(start: readonly string[], stopAt?: string): Set<string> {
    const seen = new Set(start);
    for (const file of seen) {
      if (file === stopAt) continue;
      for (const importer of importers.get(file) ?? []) seen.add(importer);
    }
    return seen;
  }

  /**
   * Every test imports App, and App imports every page. Following these imports would select everything for
   * any page. So for a page the next step is the files that work with App and name its property.
   */
  function usersOfPage(page: string): string[] {
    const className = /export class (\w+)/.exec(files.get(page) ?? '')?.[1];
    const property = new RegExp(`readonly (\\w+): ${className ?? ''};`).exec(
      files.get(pageIndex) ?? '',
    )?.[1];
    if (className === undefined || property === undefined) return [pageIndex];
    const word = new RegExp(`\\b${property}\\b`);
    return [...dependents([pageIndex])].filter((file) => {
      const text = files.get(file) ?? '';
      return file !== pageIndex && usesApp.test(text) && word.test(text);
    });
  }

  const specs = new Set<string>();
  const everythingBecause: string[] = [];
  for (const file of changed) {
    if (withoutTests.some((pattern) => pattern.test(file))) continue;
    if (file.startsWith('tests/visual/')) {
      specs.add('tests/visual/snapshots.spec.ts');
      continue;
    }
    if (!files.has(file)) {
      // A deleted test cannot run. Anything else unknown can change every test: the stand, the lock file.
      if (!isSpec(file)) everythingBecause.push(file);
      continue;
    }
    const direct = dependents([file], pageIndex);
    const viaPages = [...direct]
      .filter((dependent) => dependent.startsWith('src/pages/') && dependent !== pageIndex)
      .flatMap(usersOfPage);
    const reached = [...direct, ...dependents(file === pageIndex ? [pageIndex] : viaPages)];
    // Playwright loads the configuration and the setup itself, no test imports them.
    if (
      reached.some((path) => path === 'playwright.config.ts' || path.startsWith('tests/setup/'))
    ) {
      everythingBecause.push(file);
    }
    reached.filter(isSpec).forEach((spec) => specs.add(spec));
  }

  const selected = everythingBecause.length > 0 ? [...files.keys()].filter(isSpec) : [...specs];
  return { specs: selected.sort(), everythingBecause };
}
