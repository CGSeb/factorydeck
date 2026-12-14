import { mkdtemp, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveProjects } from './project.ts';

describe('project resolution', () => {
  it('keeps a folder outside any repository as its own project', async () => {
    const folder = await realpath(
      await mkdtemp(join(tmpdir(), 'factorydeck-plain-')),
    );
    const projects = await resolveProjects([folder], [], async () => undefined);
    expect(projects.get(folder)).toBe(folder);
  });

  it('puts a gone folder in the known project that contains it, else in itself', async () => {
    const known = '/gone/work/shop';
    const projects = await resolveProjects(
      [
        '/gone/work/shop/.claude/worktrees/fix',
        '/gone/work/shopping',
        '/gone/elsewhere',
      ],
      ['/gone/work', known],
      () => Promise.resolve(undefined),
    );
    expect(projects.get('/gone/work/shop/.claude/worktrees/fix')).toBe(known);
    expect(projects.get('/gone/work/shopping')).toBe('/gone/work');
    expect(projects.get('/gone/elsewhere')).toBe('/gone/elsewhere');
  });

  it('puts a gone folder whose name starts with two dots in the project that contains it', async () => {
    const known = '/gone/work/shop';
    const projects = await resolveProjects(
      ['/gone/work/shop/..cache'],
      [known],
      () => Promise.resolve(undefined),
    );
    expect(projects.get('/gone/work/shop/..cache')).toBe(known);
  });

  it('lets a folder resolved in the same run make its project known', async () => {
    const base = await realpath(
      await mkdtemp(join(tmpdir(), 'factorydeck-known-')),
    );
    const projects = await resolveProjects(
      [join(base, 'gone'), base],
      [],
      async () => base,
    );
    expect(projects.get(join(base, 'gone'))).toBe(base);
  });
});
