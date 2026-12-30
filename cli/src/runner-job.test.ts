import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RUN,
  acceptRuns,
  claims,
  completed,
  fakeClaude,
  jobTest,
  makeRemote,
  messages,
  passUntil,
  repoOf,
  routesOf,
  start,
  stop,
  stream,
  until,
} from './test/job-fixtures.ts';
import { shutDown } from './test/job-shutdown.ts';
import { BEAT, CLAIM, WARNING } from './test/runner-fixtures.ts';

const t = jobTest();

const PROMPT =
  'Build issue #12 with the build-feature skill. Build only issue #12; take no other issue of the queue. If an earlier attempt left a branch or a worktree for this issue, continue from it rather than failing to create it. Nobody is at the terminal: wherever the skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.';

describe('factorydeck runner start: a job', () => {
  it('clones the project, runs Claude Code on the issue, sends its events and completes the run', async () => {
    await makeRemote(t);
    const file = await stream(t, [
      { type: 'system', subtype: 'init', model: 'claude-test-1' },
      {
        type: 'assistant',
        message: {
          content: [{ type: 'text', text: '  Starting the build.  ' }],
        },
        parent_tool_use_id: null,
      },
      {
        type: 'result',
        subtype: 'success',
        is_error: false,
        num_turns: 3,
        duration_ms: 4 * 60_000 + 5_000,
        total_cost_usd: 1.234,
        result: 'Issue #12 is reviewable.',
      },
    ]);
    await fakeClaude(t, `cat "${file}"\nexit 0`);
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    expect(await completed(t)).toEqual({
      outcome: 'succeeded',
      exitCode: 0,
      result: 'Issue #12 is reviewable.',
      failure: null,
    });
    expect(messages(t)).toEqual([
      'text: Claude Code started with claude-test-1',
      'text: Starting the build.',
      'summary: Finished after 3 turns in 4 min, $1.23',
    ]);
    const repo = repoOf(t);
    expect((await readFile(path.join(t.fake, 'cwd.txt'), 'utf8')).trim()).toBe(
      repo,
    );
    expect(await readFile(path.join(t.fake, 'stdin.txt'), 'utf8')).toBe(PROMPT);
    expect(
      (await readFile(path.join(t.fake, 'args.txt'), 'utf8'))
        .trim()
        .split('\n'),
    ).toEqual([
      '--print',
      '--verbose',
      '--output-format',
      'stream-json',
      '--dangerously-skip-permissions',
    ]);
    const env = await readFile(path.join(t.fake, 'env.txt'), 'utf8');
    expect(env).toContain('FACTORYDECK_JOB_ID=7\n');
    expect(env).toContain('FACTORYDECK_RUN_ID=41\n');
    expect(env).toContain(`FAKE_DIR=${t.fake}\n`);
    const ran = await stop(t);
    expect(ran.stdout.slice(3)).toEqual([
      '#12 widgets (build): started',
      '#12 widgets (build): succeeded',
      'Runner stopped.',
    ]);
    expect(ran.stderr).toEqual([WARNING]);
    expect(ran.code).toBe(0);
  });

  it('lists the run in its heartbeats until the completion is accepted, and claims without excluding its project', async () => {
    await makeRemote(t);
    await fakeClaude(t, 'wait_for gate\nexit 0');
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t, ['--slots', '2']);
    await passUntil(t, 30_000, () =>
      expect(
        routesOf(t, BEAT).some((beat) =>
          (beat.body as { runs: number[] }).runs.includes(41),
        ),
      ).toBe(true),
    );
    await passUntil(t, 5000, () =>
      expect(routesOf(t, CLAIM).length).toBeGreaterThan(1),
    );
    for (const claim of routesOf(t, CLAIM)) {
      expect(Object.keys(claim.body as object)).toEqual([
        'instance',
        'roleAgents',
      ]);
    }
  });

  it('shuts down a runner whose agent survives SIGTERM', async () => {
    await makeRemote(t);
    await fakeClaude(t, `trap '' TERM\ntouch "$FAKE_DIR/deaf"\nwait_for gate`);
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await until(() => access(path.join(t.fake, 'deaf')));
    await shutDown(t, 100);
    expect((await t.ran)?.stdout.at(-1)).toBe('Runner stopped.');
  });
});
