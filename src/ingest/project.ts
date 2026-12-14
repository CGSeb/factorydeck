import { existsSync } from 'node:fs';
import { relative, isAbsolute, sep } from 'node:path';

function isInside(folder: string, root: string): boolean {
  const path = relative(root, folder);
  return (
    path === '' ||
    (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path))
  );
}

/**
 * Resolves the project of working directories (docs/product/data.md). Folders that still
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
  const gone: string[] = [];
  for (const cwd of unique) {
    if (!existsSync(cwd)) {
      gone.push(cwd);
      continue;
    }
    const root = (await findRoot(cwd)) ?? cwd;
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
