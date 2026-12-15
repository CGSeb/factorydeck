import { existsSync } from 'node:fs';
import { mapConcurrent } from './concurrent.ts';
import { isInside } from './inside.ts';

const ROOT_LOOKUPS = 8;

/**
 * Resolves the project of working directories (docs/guide/concepts.md). Folders that still
 * exist are resolved first, so that a gone folder can fall inside a project they made known.
 */
export async function resolveProjects(
  cwds: readonly string[],
  knownRoots: Iterable<string>,
  findRoot: (cwd: string) => Promise<string | undefined>,
): Promise<Map<string, string>> {
  const roots = new Set(knownRoots);
  const projects = new Map<string, string>();
  const unique = [...new Set(cwds)];
  const exists = new Map(unique.map((cwd) => [cwd, existsSync(cwd)]));
  const gone = unique.filter((cwd) => exists.get(cwd) === false);
  const present = unique.filter((cwd) => exists.get(cwd) === true);
  const found = await mapConcurrent(present, ROOT_LOOKUPS, findRoot);
  for (const [index, cwd] of present.entries()) {
    const root = found[index] ?? cwd;
    projects.set(cwd, root);
    roots.add(root);
  }
  for (const cwd of gone) {
    const containing = [...roots]
      .filter((root) => isInside(cwd, root))
      .sort((a, b) => b.length - a.length)[0];
    projects.set(cwd, containing ?? cwd);
  }
  return projects;
}
