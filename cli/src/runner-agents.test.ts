import {
  chmod,
  mkdir,
  mkdtemp,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findAgents } from './runner/agents.ts';

let root: string;

async function folder(name: string): Promise<string> {
  const dir = path.join(root, name);
  await mkdir(dir, { recursive: true });
  return dir;
}

async function program(
  dir: string,
  mode: number,
  name = 'claude',
): Promise<void> {
  const file = path.join(dir, name);
  await writeFile(file, '#!/bin/sh\n');
  await chmod(file, mode);
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'factorydeck-agents-'));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('the agents of a runner', () => {
  it('finds claude-code from an executable claude on the PATH', async () => {
    const bin = await folder('bin');
    await program(bin, 0o755);
    expect(await findAgents(bin, root)).toEqual(['claude-code']);
  });

  it('finds none without a PATH, with an empty one, or without claude', async () => {
    const bin = await folder('bin');
    expect(await findAgents(undefined, root)).toEqual([]);
    expect(await findAgents('', root)).toEqual([]);
    expect(await findAgents(bin, root)).toEqual([]);
  });

  it('ignores empty PATH entries rather than reading the current folder', async () => {
    await program(root, 0o755);
    expect(await findAgents(`:${path.delimiter}`, root)).toEqual([]);
  });

  it('resolves a relative PATH entry from the current folder, as the shell does', async () => {
    await program(await folder('tools'), 0o755);
    expect(await findAgents('tools', root)).toEqual(['claude-code']);
  });

  it.each([
    [
      'a file without the execute bit',
      async (dir: string) => program(dir, 0o644),
    ],
    ['a directory', async (dir: string) => mkdir(path.join(dir, 'claude'))],
    [
      'a broken link',
      async (dir: string) =>
        symlink(path.join(dir, 'missing'), path.join(dir, 'claude')),
    ],
  ])('counts %s as not found, and keeps looking', async (_, make) => {
    const first = await folder('first');
    await make(first);
    expect(await findAgents(first, root)).toEqual([]);
    const second = await folder('second');
    await program(second, 0o700);
    expect(
      await findAgents([first, '', second].join(path.delimiter), root),
    ).toEqual(['claude-code']);
  });

  it('follows a link to an executable', async () => {
    const real = await folder('real');
    await program(real, 0o755);
    const bin = await folder('bin');
    await symlink(path.join(real, 'claude'), path.join(bin, 'claude'));
    expect(await findAgents(bin, root)).toEqual(['claude-code']);
  });

  it('finds codex from an executable codex on the PATH, after claude-code', async () => {
    const bin = await folder('bin');
    await program(bin, 0o755, 'codex');
    expect(await findAgents(bin, root)).toEqual(['codex']);
    await program(await folder('other'), 0o755);
    expect(
      await findAgents(
        [bin, path.join(root, 'other')].join(path.delimiter),
        root,
      ),
    ).toEqual(['claude-code', 'codex']);
  });

  it('finds opencode from an executable opencode on the PATH, after codex', async () => {
    const bin = await folder('bin');
    await program(bin, 0o755, 'opencode');
    expect(await findAgents(bin, root)).toEqual(['opencode']);
    await program(await folder('other'), 0o755, 'codex');
    expect(
      await findAgents(
        [bin, path.join(root, 'other')].join(path.delimiter),
        root,
      ),
    ).toEqual(['codex', 'opencode']);
    await program(await folder('third'), 0o755);
    expect(
      await findAgents(
        [path.join(root, 'third'), bin, path.join(root, 'other')].join(
          path.delimiter,
        ),
        root,
      ),
    ).toEqual(['claude-code', 'codex', 'opencode']);
  });

  it('reports only the agents it has an adapter for', async () => {
    const bin = await folder('bin');
    for (const name of ['gemini', 'cursor-agent', 'copilot']) {
      await writeFile(path.join(bin, name), '');
      await chmod(path.join(bin, name), 0o755);
    }
    expect(await findAgents(bin, root)).toEqual([]);
  });
});
