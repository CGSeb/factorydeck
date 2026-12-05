import { access } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  command,
  completed as itemCompleted,
  started,
} from './test/codex-fixtures.ts';
import {
  RUN,
  acceptRuns,
  claims,
  completeKey,
  completed,
  fakeAgent,
  jobTest,
  line,
  makeRemote,
  messages,
  open,
  passUntil,
  routesOf,
  start,
  until,
} from './test/job-fixtures.ts';

const t = jobTest();
const MINUTE = 60_000;
const CODEX_RUN = { ...RUN, agent: 'codex' };
const THREAD = { type: 'thread.started', thread_id: 'thread-1' };

async function codexJob(script: string): Promise<void> {
  await makeRemote(t);
  await fakeAgent(t, 'codex', script);
  claims(t, [CODEX_RUN]);
  acceptRuns(t);
  void start(t);
}

async function waitReal(ms: number): Promise<void> {
  // real-time-ok: each caller asserts that nothing happens over a real interval, and no event marks an absence
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

describe('factorydeck runner start: an idle Codex', () => {
  it('counts a line over 16 MB as output for the idle clock', async () => {
    await codexJob(
      [
        line(THREAD),
        'wait_for long',
        `head -c ${String(16 * 1024 * 1024 + 1)} /dev/zero | tr '\\0' a`,
        'echo',
        'touch "$FAKE_DIR/written"',
        'wait_for never',
      ].join('\n'),
    );
    await passUntil(t, 1000, () =>
      expect(messages(t)).toEqual(['text: Codex started']),
    );
    t.clock.advance(20 * MINUTE);
    await open(t, 'long');
    await until(async () =>
      expect(await exists(path.join(t.fake, 'written'))).toBe(true),
    );
    await waitReal(300);
    t.clock.advance(20 * MINUTE);
    await waitReal(100);
    expect(routesOf(t, completeKey())).toEqual([]);
    t.clock.advance(10 * MINUTE);
    expect(((await completed(t)) as { outcome: string }).outcome).toBe('idle');
  }, 30_000);

  it('pauses the idle clock while an item runs, and sends no summary when idle', async () => {
    await codexJob(
      [
        line(THREAD),
        line(started(command('c', 'pnpm build-feature'))),
        'wait_for done',
        line(itemCompleted(command('c', 'pnpm build-feature', 0))),
        'wait_for never',
      ].join('\n'),
    );
    await passUntil(t, 1000, () =>
      expect(messages(t)).toEqual([
        'text: Codex started',
        'action: Run pnpm build-feature',
      ]),
    );
    t.clock.advance(45 * MINUTE);
    await waitReal(100);
    expect(routesOf(t, completeKey())).toEqual([]);
    await open(t, 'done');
    await waitReal(100);
    t.clock.advance(29 * MINUTE);
    await waitReal(100);
    expect(routesOf(t, completeKey())).toEqual([]);
    t.clock.advance(MINUTE);
    expect(((await completed(t)) as { outcome: string }).outcome).toBe('idle');
    expect(messages(t).some((m) => m.startsWith('summary'))).toBe(false);
  });

  it('stops as idle a Codex that hangs after writing its plan', async () => {
    await codexJob(
      [
        line(THREAD),
        line(started({ id: 'p', type: 'todo_list', items: [] })),
        'wait_for never',
      ].join('\n'),
    );
    await passUntil(t, 1000, () =>
      expect(messages(t)).toEqual([
        'text: Codex started',
        'action: Update the plan',
      ]),
    );
    t.clock.advance(30 * MINUTE);
    expect(((await completed(t)) as { outcome: string }).outcome).toBe('idle');
  });
});
