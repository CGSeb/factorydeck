import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MEMORY_FILE,
  REMEMBERED_ISSUES,
  ClonePool,
  cloneWorkspace,
} from './runner/clones.ts';
import {
  RUN,
  acceptRuns,
  claims,
  fakeClaude,
  jobTest,
  makeRemote,
  open,
  pass,
  repoOf,
  start,
  stop,
  until,
} from './test/job-fixtures.ts';

describe('the clones of a project on one runner', () => {
  let home: string;
  const where = () => ({
    home,
    origin: 'http://deck.example.test',
    slug: 'widgets',
  });
  const project = () =>
    path.join(home, 'runner', 'deck.example.test', 'widgets');

  beforeEach(async () => {
    home = await mkdtemp(path.join(tmpdir(), 'clones-'));
  });
  afterEach(() => rm(home, { recursive: true, force: true }));

  it('names clone 1 as before and clone k from 2 in a slot folder', () => {
    expect(cloneWorkspace(where(), 1)).toEqual({
      project: project(),
      repo: path.join(project(), 'repo'),
    });
    expect(cloneWorkspace(where(), 3)).toEqual({
      project: path.join(project(), 'slot-3'),
      repo: path.join(project(), 'slot-3', 'repo'),
    });
  });

  it('gives the lowest free clone, and never one that is busy', async () => {
    const pool = new ClonePool(3);
    const numbers = [];
    for (const issue of [1, 2, 3]) {
      numbers.push((await pool.take(where(), String(issue), issue))?.number);
    }
    expect(numbers).toEqual([1, 2, 3]);
    expect(await pool.take(where(), '4', 4)).toBeUndefined();
  });

  it('takes the free clone of an earlier run of the same issue, the most recent first', async () => {
    const pool = new ClonePool(3);
    const a = await pool.take(where(), '7', 10);
    const b = await pool.take(where(), '7', 20);
    const c = await pool.take(where(), '8', 30);
    expect([a?.number, b?.number, c?.number]).toEqual([1, 2, 3]);
    for (const clone of [a, b, c]) {
      if (clone !== undefined) pool.release('widgets', clone);
    }
    expect((await pool.take(where(), '7', 40))?.number).toBe(2);
    expect((await pool.take(where(), '7', 50))?.number).toBe(1);
    expect((await pool.take(where(), '7', 60))?.number).toBe(3);
  });

  it('starts from the lowest free clone when the earlier clone is busy with another issue', async () => {
    const pool = new ClonePool(2);
    const first = await pool.take(where(), '7', 10);
    expect(first?.number).toBe(1);
    if (first !== undefined) pool.release('widgets', first);
    expect((await pool.take(where(), '9', 20))?.number).toBe(1);
    expect((await pool.take(where(), '7', 30))?.number).toBe(2);
  });

  it('remembers across a restart, and ignores a clone above its slots', async () => {
    const before = new ClonePool(3);
    await before.take(where(), '1', 1);
    await before.take(where(), '2', 2);
    await before.take(where(), '7', 3);
    const after = new ClonePool(3);
    expect((await after.take(where(), '7', 4))?.number).toBe(3);
    const fewer = new ClonePool(2);
    expect((await fewer.take(where(), '7', 5))?.number).toBe(1);
    const single = new ClonePool(1);
    expect((await single.take(where(), '7', 6))?.number).toBe(1);
  });

  it('counts an unreadable or invalid memory as empty and rewrites it', async () => {
    await mkdir(project(), { recursive: true });
    for (const content of ['', '{', '[]', '{"issues":{"1":[{"clone":"x"}]}}']) {
      await writeFile(path.join(project(), MEMORY_FILE), content);
      const pool = new ClonePool(2);
      expect((await pool.take(where(), '1', 5))?.number).toBe(1);
      expect(
        JSON.parse(await readFile(path.join(project(), MEMORY_FILE), 'utf8')),
      ).toEqual({ issues: { '1': [{ clone: 1, at: 5 }] } });
    }
  });

  it('ignores a failed write and leaves no temporary file', async () => {
    await mkdir(project(), { recursive: true });
    await mkdir(path.join(project(), MEMORY_FILE));
    const pool = new ClonePool(2);
    expect((await pool.take(where(), '1', 5))?.number).toBe(1);
    expect(await readdir(project())).toEqual([MEMORY_FILE]);
  });

  it('keeps only the most recently recorded issues', async () => {
    const pool = new ClonePool(1);
    for (let issue = 1; issue <= REMEMBERED_ISSUES + 5; issue += 1) {
      const clone = await pool.take(where(), String(issue), issue);
      if (clone !== undefined) pool.release('widgets', clone);
    }
    const memory = JSON.parse(
      await readFile(path.join(project(), MEMORY_FILE), 'utf8'),
    ) as { issues: Record<string, unknown> };
    const kept = Object.keys(memory.issues).map(Number);
    expect(kept).toHaveLength(REMEMBERED_ISSUES);
    expect(Math.min(...kept)).toBe(6);
  });
});

describe('factorydeck runner start: parallel jobs of one project', () => {
  const t = jobTest();

  it('runs two jobs of one project at once, in two clones, with no exclude', async () => {
    await makeRemote(t);
    await fakeClaude(t, 'pwd >> "$FAKE_DIR/cwds.txt"\nwait_for gate\nexit 0');
    claims(t, [RUN, { ...RUN, id: 42, jobId: 8, issue: 13 }]);
    acceptRuns(t, 41, 42);
    void start(t, ['--slots', '2']);
    await pass(t, 5000);
    const cwds = path.join(t.fake, 'cwds.txt');
    await until(async () => {
      expect(
        (await readFile(cwds, 'utf8').catch(() => '')).split('\n'),
      ).toHaveLength(3);
    });
    const seen = (await readFile(cwds, 'utf8'))
      .split('\n')
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
    const second = path.join(path.dirname(repoOf(t)), 'slot-2', 'repo');
    expect(seen).toEqual(
      [realpathSync(repoOf(t)), realpathSync(second)].sort((a, b) =>
        a.localeCompare(b),
      ),
    );
    await open(t, 'gate');
    await until(async () => {
      expect(
        await readFile(path.join(path.dirname(repoOf(t)), MEMORY_FILE), 'utf8'),
      ).toContain('"13"');
    });
    await stop(t);
  });
});
