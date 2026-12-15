import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execCommand } from '../exec.ts';
import { plainRepositoryRoot } from './git-root.ts';

let root: string;

function git(cwd: string, ...args: string[]): void {
  execFileSync(
    'git',
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      '-c',
      'protocol.file.allow=always',
      ...args,
    ],
    { cwd, stdio: 'ignore' },
  );
}

async function gitAnswer(cwd: string): Promise<string | undefined> {
  const out = await execCommand(
    'git',
    ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    cwd,
  );
  const commonDir = (out ?? '').trim();
  return commonDir === '' ? undefined : path.dirname(commonDir);
}

async function repository(name: string): Promise<string> {
  const folder = path.join(root, name);
  await mkdir(folder, { recursive: true });
  git(folder, 'init', '-q');
  git(folder, 'commit', '-q', '--allow-empty', '-m', 'init');
  return folder;
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'factorydeck-git-root-'));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe.skipIf(process.getuid === undefined)('plainRepositoryRoot', () => {
  it('gives what git gives for a repository and a folder inside it', async () => {
    const shop = await repository('shop');
    const folder = path.join(shop, 'src', 'deep');
    await mkdir(folder, { recursive: true });

    for (const cwd of [shop, folder]) {
      const found = await plainRepositoryRoot(cwd, {});
      expect(found).toBeDefined();
      expect(found).toBe(await gitAnswer(cwd));
    }
  });

  it('gives the real path, as git does, for a folder reached through a link', async () => {
    const shop = await repository('shop');
    const link = path.join(root, 'link');
    await symlink(shop, link);

    expect(await plainRepositoryRoot(link, {})).toBe(await gitAnswer(link));
  });

  it('gives the nearest repository for a repository nested in another', async () => {
    const outer = await repository('outer');
    const inner = path.join(outer, 'inner');
    await mkdir(inner);
    git(inner, 'init', '-q');

    expect(await plainRepositoryRoot(inner, {})).toBe(await gitAnswer(inner));
  });

  it('leaves a worktree, a submodule and a folder outside any repository to git', async () => {
    const shop = await repository('shop');
    const worktree = path.join(root, 'shop-feature');
    git(shop, 'worktree', 'add', '-q', worktree);
    const library = await repository('library');
    git(shop, 'submodule', 'add', '-q', library, 'vendor/library');
    const loose = path.join(root, 'loose');
    await mkdir(loose);

    for (const cwd of [worktree, path.join(shop, 'vendor', 'library'), loose]) {
      expect(await plainRepositoryRoot(cwd, {})).toBeUndefined();
    }
  });

  it('leaves the folder to git when a variable changes how git finds the repository', async () => {
    const shop = await repository('shop');

    expect(
      await plainRepositoryRoot(shop, { GIT_CEILING_DIRECTORIES: root }),
    ).toBeUndefined();
    expect(await plainRepositoryRoot(shop, { GIT_DIR: '' })).toBe(
      await gitAnswer(shop),
    );
  });

  it('leaves a folder that could be a bare repository, or a .git that is a file, to git', async () => {
    const odd = path.join(root, 'odd');
    await mkdir(odd);
    await writeFile(path.join(odd, 'HEAD'), 'ref: refs/heads/main\n');
    const linked = path.join(root, 'linked');
    await mkdir(linked);
    await writeFile(path.join(linked, '.git'), 'gitdir: /nowhere\n');

    expect(await plainRepositoryRoot(odd, {})).toBeUndefined();
    expect(await plainRepositoryRoot(linked, {})).toBeUndefined();
  });

  it('gives nothing for a folder that is gone', async () => {
    expect(
      await plainRepositoryRoot(path.join(root, 'gone'), {}),
    ).toBeUndefined();
  });
});
