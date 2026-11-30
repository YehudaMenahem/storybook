import { isAbsolute } from 'node:path';

import {
  findTsconfigPathForPath,
  getTsconfigPathsBaseDir,
  supportedExtensions,
} from 'storybook/internal/common';
import { extractJSDocInfo } from 'storybook/internal/csf-tools';

import * as TsconfigPaths from 'tsconfig-paths';

import { cached, cachedResolveImport } from './utils.ts';

/**
 * Helpers that every docgen engine uses to resolve component imports. They live apart from
 * `reactDocgen.ts`, so loading them does not load the optional `react-docgen` package.
 */

export function matchPath(id: string, importerPath?: string) {
  importerPath ??= process.cwd();
  const tsconfig = getTsConfig(importerPath);

  if (tsconfig.resultType === 'success') {
    const match = TsconfigPaths.createMatchPath(
      getTsconfigPathsBaseDir(tsconfig.configFileAbsolutePath),
      tsconfig.paths,
      ['browser', 'module', 'main']
    );
    return match(id, undefined, undefined, supportedExtensions) ?? id;
  }
  return id;
}

// A paths value such as `${configDir}/src/*` can miss the file while the key still names the alias.
export function matchesTsconfigPathKey(id: string, importerPath?: string): boolean {
  importerPath ??= process.cwd();
  const tsconfig = getTsConfig(importerPath);
  if (tsconfig.resultType !== 'success') {
    return false;
  }

  return Object.keys(tsconfig.paths).some((pattern) => pathKeyMatches(pattern, id));
}

function pathKeyMatches(pattern: string, id: string): boolean {
  const star = pattern.indexOf('*');
  if (star === -1) {
    return pattern === id;
  }

  const prefix = pattern.slice(0, star);
  const suffix = pattern.slice(star + 1);
  const catchesEverySpecifier = prefix.length === 0 && suffix.length === 0;
  if (catchesEverySpecifier) {
    return false;
  }
  // A `*` has to consume one character.
  return id.length > prefix.length + suffix.length && id.startsWith(prefix) && id.endsWith(suffix);
}

/**
 * Whether `importId` is a package specifier that should keep its source when building
 * `packageName`-rewritten import statements. Relative paths, absolute paths, `~`/`#` aliases, and
 * tsconfig `paths` aliases are own-source and return false; bare package specifiers (resolved or
 * not) return true.
 */
export function isPackageImportId(importId: string, importerPath?: string): boolean {
  importerPath ??= process.cwd();
  // `~` and `#` are bundler and Node aliases.
  if (
    importId.startsWith('.') ||
    importId.startsWith('~') ||
    importId.startsWith('#') ||
    isAbsolute(importId)
  ) {
    return false;
  }

  const matched = matchPath(importId, importerPath);
  const matchesConfiguredPath = matchesTsconfigPathKey(importId, importerPath);
  const pathsMatch = matched !== importId || matchesConfiguredPath;
  if (!pathsMatch) {
    return true;
  }

  // A paths key may also name a real package; keep the package when node resolves it.
  try {
    cachedResolveImport(importId, { basedir: importerPath });
    return true;
  } catch {
    return false;
  }
}

export const getTsConfig = cached(
  (path: string) => {
    // `path` may be a source file (export resolution) or a directory (makeFsImporter basedir).
    const tsconfigPath = findTsconfigPathForPath(path);
    if (!tsconfigPath) {
      return { resultType: 'failed' as const, message: "Couldn't find tsconfig.json" };
    }
    return TsconfigPaths.loadConfig(tsconfigPath);
  },
  { name: 'getTsConfig' }
);

export function getImportTag(docgen: { description?: string }) {
  const jsdocComment = docgen?.description;
  const tags = jsdocComment ? extractJSDocInfo(jsdocComment).tags : undefined;
  return tags?.import?.[0];
}
