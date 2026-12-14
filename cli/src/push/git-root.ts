import type { Stats } from 'node:fs';
import { lstat, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

const DISCOVERY_VARIABLES = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_COMMON_DIR',
  'GIT_CEILING_DIRECTORIES',
  'GIT_DISCOVERY_ACROSS_FILESYSTEM',
];

async function statOf(file: string): Promise<Stats | undefined> {
  return stat(file).catch(() => undefined);
}

function ownedBy(uid: number, ...items: Stats[]): boolean {
  return items.every((item) => item.uid === uid);
}

type Found =
  { kind: 'root'; root: string } | { kind: 'none' } | { kind: 'ask-git' };

const NONE: Found = { kind: 'none' };
const ASK_GIT: Found = { kind: 'ask-git' };

async function repositoryAt(folder: string, uid: number): Promise<Found> {
  const [dotGit, bareHead] = await Promise.all([
    lstat(path.join(folder, '.git')).catch(() => undefined),
    statOf(path.join(folder, 'HEAD')),
  ]);
  if (bareHead !== undefined) return ASK_GIT;
  if (dotGit === undefined) return NONE;
  if (!dotGit.isDirectory()) return ASK_GIT;
  const [owner, head, commonDir] = await Promise.all([
    statOf(folder),
    statOf(path.join(folder, '.git', 'HEAD')),
    statOf(path.join(folder, '.git', 'commondir')),
  ]);
  if (owner === undefined || head === undefined || commonDir !== undefined) {
    return ASK_GIT;
  }
  if (!ownedBy(uid, owner, dotGit)) return ASK_GIT;
  const gitDir = await realpath(path.join(folder, '.git'));
  return { kind: 'root', root: path.dirname(gitDir) };
}

/**
 * The root `git rev-parse --git-common-dir` gives for a folder inside a plain repository
 * (a `.git` folder owned by this user, on the same file system), found without starting git.
 * `undefined` for every other case (a worktree, a submodule, a bare repository, a folder
 * outside any repository, a GIT_* discovery variable), which git itself must answer.
 */
export async function plainRepositoryRoot(
  cwd: string,
  env: Readonly<Record<string, string | undefined>>,
): Promise<string | undefined> {
  const uid = process.getuid?.();
  if (uid === undefined) return undefined;
  if (DISCOVERY_VARIABLES.some((name) => (env[name] ?? '') !== '')) {
    return undefined;
  }
  let folder = path.resolve(cwd);
  const start = await statOf(folder);
  if (start === undefined) return undefined;
  for (;;) {
    if (path.basename(folder) === '.git') return undefined;
    const found = await repositoryAt(folder, uid).catch(() => ASK_GIT);
    if (found.kind === 'ask-git') return undefined;
    if (found.kind === 'root') return found.root;
    const parent = path.dirname(folder);
    if (parent === folder) return undefined;
    const above = await statOf(parent);
    if (above === undefined || above.dev !== start.dev) return undefined;
    folder = parent;
  }
}
