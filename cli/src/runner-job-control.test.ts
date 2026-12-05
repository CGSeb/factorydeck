import { execFileSync } from 'node:child_process';
import { access, chmod, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RUN,
  acceptRuns,
  claims,
  completeKey,
  completed,
  fakeClaude,
  jobTest,
  line,
  makeRemote,
  messages,
  open,
  pass,
  passUntil,
  routesOf,
  start,
  stop,
  text,
  until,
} from './test/job-fixtures.ts';
import { HANG } from './test/docker-fixtures.ts';
import { BEAT } from './test/runner-fixtures.ts';

const t = jobTest();
const MINUTE = 60_000;

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function waitReal(ms: number): Promise<void> {
  // real-time-ok: each caller asserts that nothing happens over a real interval, and no event marks an absence
  await new Promise((resolve) => setTimeout(resolve, ms));
}

const toolUse = line({
  type: 'assistant',
  message: {
    content: [
      {
        type: 'tool_use',
        id: 'slow',
        name: 'Bash',
        input: { command: 'pnpm check' },
      },
    ],
  },
});
const toolResult = line({
  type: 'user',
  message: {
    content: [
      {
        type: 'tool_result',
        tool_use_id: 'slow',
        is_error: true,
        content: 'boom',
      },
    ],
  },
  parent_tool_use_id: 'task-1',
});

describe('factorydeck runner start: an idle agent', () => {
  it('stops an agent that writes no line for 30 minutes and completes the run idle', async () => {
    await makeRemote(t);
    await fakeClaude(
      t,
      `${text('Working')}\nwait_for never\necho never > "$FAKE_DIR/reached"`,
    );
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await passUntil(t, 1000, () =>
      expect(messages(t)).toEqual(['text: Working']),
    );
    t.clock.advance(29 * MINUTE);
    await waitReal(100);
    expect(routesOf(t, completeKey())).toEqual([]);
    t.clock.advance(MINUTE);
    expect(await completed(t)).toEqual({
      outcome: 'idle',
      exitCode: null,
      result: 'Working',
      failure: null,
    });
    expect((await stop(t)).stdout).toContain('#12 widgets (build): idle');
    expect(await exists(path.join(t.fake, 'reached'))).toBe(false);
  });

  it('pauses the clock while a tool runs, and counts subagent lines', async () => {
    await makeRemote(t);
    await fakeClaude(
      t,
      `${toolUse}\nwait_for result\n${toolResult}\nwait_for never`,
    );
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await passUntil(t, 1000, () =>
      expect(messages(t)).toEqual(['action: Run pnpm check']),
    );
    t.clock.advance(45 * MINUTE);
    await waitReal(100);
    expect(routesOf(t, completeKey())).toEqual([]);
    await open(t, 'result');
    await passUntil(t, 1000, () =>
      expect(messages(t)).toEqual([
        'action: Run pnpm check',
        'failure: failed: boom',
      ]),
    );
    t.clock.advance(29 * MINUTE);
    await waitReal(100);
    expect(routesOf(t, completeKey())).toEqual([]);
    t.clock.advance(MINUTE);
    expect(((await completed(t)) as { outcome: string }).outcome).toBe('idle');
  });
});

describe('factorydeck runner start: cancel, drop and stop', () => {
  it('stops and completes cancelled a run the heartbeat lists in cancel', async () => {
    await makeRemote(t);
    await fakeClaude(t, `${text('Working')}\nwait_for never`);
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await passUntil(t, 1000, () =>
      expect(messages(t)).toEqual(['text: Working']),
    );
    t.cancel = [41, 999];
    await pass(t, 30_000);
    expect(await completed(t)).toEqual({
      outcome: 'cancelled',
      exitCode: null,
      result: 'Working',
      failure: null,
    });
    expect((await stop(t)).stdout).toContain('#12 widgets (build): cancelled');
  });

  it('stops git and completes cancelled a run cancelled during its fetch', async () => {
    await makeRemote(t);
    const realGit = execFileSync('sh', ['-c', 'command -v git'], {
      encoding: 'utf8',
    }).trim();
    await writeFile(
      path.join(t.bin, 'git'),
      `#!/bin/sh\nif [ "$1" = fetch ]; then touch "$FAKE_DIR/fetching"; ${HANG}; fi\nexec ${realGit} "$@"\n`,
    );
    await chmod(path.join(t.bin, 'git'), 0o755);
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await until(async () =>
      expect(await exists(path.join(t.fake, 'fetching'))).toBe(true),
    );
    t.cancel = [41];
    await pass(t, 30_000);
    expect(((await completed(t)) as { outcome: string }).outcome).toBe(
      'cancelled',
    );
    expect(await exists(path.join(t.fake, 'env.txt'))).toBe(false);
  });

  it('stops a dropped run without completing it, and drops its unsent events', async () => {
    await makeRemote(t);
    await fakeClaude(
      t,
      `${text('Working')}\nwait_for more\n${text('Unsent')}\nwait_for never`,
    );
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await passUntil(t, 1000, () =>
      expect(messages(t)).toEqual(['text: Working']),
    );
    t.server.route('POST /api/cli/runner/runs/41/events', () => ({
      status: 503,
    }));
    await open(t, 'more');
    await passUntil(t, 1000, () =>
      expect(
        routesOf(t, 'POST /api/cli/runner/runs/41/events').length,
      ).toBeGreaterThan(1),
    );
    const beatsBefore = routesOf(t, BEAT).length;
    t.drop = [41];
    await passUntil(t, 30_000, () =>
      expect(
        routesOf(t, BEAT)
          .slice(beatsBefore)
          .some((beat) => (beat.body as { runs: number[] }).runs.length === 0),
      ).toBe(true),
    );
    const sends = routesOf(t, 'POST /api/cli/runner/runs/41/events').length;
    t.clock.advance(60_000);
    await waitReal(300);
    expect(routesOf(t, 'POST /api/cli/runner/runs/41/events')).toHaveLength(
      sends,
    );
    const ran = await stop(t);
    expect(routesOf(t, completeKey())).toEqual([]);
    expect(ran.stdout.filter((out) => out.startsWith('#12'))).toEqual([
      '#12 widgets (build): started',
    ]);
  });

  it('on Ctrl-C, stops its agents, sends their pending events, completes them failed and exits 0', async () => {
    await makeRemote(t);
    await fakeClaude(
      t,
      `${text('Working')}\nwait_for more\n${text('Last words')}\nwait_for never`,
    );
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await passUntil(t, 1000, () =>
      expect(messages(t)).toEqual(['text: Working']),
    );
    t.server.route('POST /api/cli/runner/runs/41/events', () => ({
      status: 503,
    }));
    await open(t, 'more');
    await passUntil(t, 1000, () =>
      expect(
        routesOf(t, 'POST /api/cli/runner/runs/41/events').length,
      ).toBeGreaterThan(1),
    );
    acceptRuns(t);
    const ran = await stop(t);
    expect(ran.code).toBe(0);
    expect(ran.stdout.slice(-2)).toEqual([
      '#12 widgets (build): failed: The runner was stopped',
      'Runner stopped.',
    ]);
    expect(messages(t)).toEqual(['text: Working', 'text: Last words']);
    expect(routesOf(t, completeKey()).map((received) => received.body)).toEqual(
      [
        {
          outcome: 'failed',
          exitCode: null,
          result: 'Last words',
          failure: 'The runner was stopped',
        },
      ],
    );
  });

  it('on Ctrl-C, tries each completion once', async () => {
    await makeRemote(t);
    await fakeClaude(t, `${text('Working')}\nwait_for never`);
    claims(t, [RUN]);
    acceptRuns(t);
    t.server.route(completeKey(), () => ({ status: 503 }));
    void start(t);
    await passUntil(t, 1000, () =>
      expect(messages(t)).toEqual(['text: Working']),
    );
    const ran = await stop(t);
    expect(ran.stdout.at(-1)).toBe('Runner stopped.');
    expect(routesOf(t, completeKey())).toHaveLength(1);
  });
});
