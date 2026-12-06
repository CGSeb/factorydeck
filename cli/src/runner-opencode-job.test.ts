import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SESSION, completedTool, textPart } from './test/opencode-fixtures.ts';
import {
  RUN,
  acceptRuns,
  claims,
  completed,
  fakeAgent,
  jobTest,
  line,
  makeRemote,
  messages,
  open,
  repoOf,
  routesOf,
  start,
  stop,
  stream,
  until,
} from './test/job-fixtures.ts';
import { BEAT } from './test/runner-fixtures.ts';

const t = jobTest();
const OPENCODE_RUN = { ...RUN, agent: 'opencode' };
const PROMPT =
  'Build issue #12 with the build-feature skill. Build only issue #12; take no other issue of the queue. If an earlier attempt left a branch or a worktree for this issue, continue from it rather than failing to create it. Nobody is at the terminal: wherever the skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge. This run ends when your turn ends: start every agent you need (worker, debugger, reviewer, shipper, spec check) in the foreground and wait for its result before going on, never end your turn while an agent or a command you started still runs, and so go through the whole skill (review, score, ship, merge or hand-over) within this run.';

async function opencodeJob(script: string): Promise<void> {
  await makeRemote(t);
  await fakeAgent(t, 'opencode', script);
  claims(t, [OPENCODE_RUN]);
  acceptRuns(t);
  void start(t);
}

async function exists(file: string): Promise<boolean> {
  try {
    await readFile(file);
    return true;
  } catch {
    return false;
  }
}

describe('factorydeck runner start: an OpenCode job', () => {
  it('runs OpenCode on the issue in the clone, maps its stream and sums it up', async () => {
    await makeRemote(t);
    const file = await stream(t, [
      { type: 'step_start', timestamp: 1, sessionID: SESSION, part: {} },
      completedTool('shell', { command: 'pnpm check' }),
      textPart('Issue #12 is reviewable.'),
      { type: 'step_finish', timestamp: 2, sessionID: SESSION, part: {} },
    ]);
    await fakeAgent(
      t,
      'opencode',
      `wait_for go\ncat "${file}"\necho 'a warning' >&2\nexit 0`,
    );
    claims(t, [OPENCODE_RUN]);
    acceptRuns(t);
    void start(t);
    await until(async () =>
      expect(await exists(path.join(t.fake, 'stdin.txt'))).toBe(true),
    );
    t.clock.advance(4 * 60_000 + 5000);
    await open(t, 'go');
    expect(await completed(t)).toEqual({
      outcome: 'succeeded',
      exitCode: 0,
      result: 'Issue #12 is reviewable.',
      failure: null,
      sessionId: SESSION,
    });
    expect(messages(t)).toEqual([
      'action: Run pnpm check',
      'text: Issue #12 is reviewable.',
      'summary: Finished after 1 step in 4 min',
    ]);
    expect((await readFile(path.join(t.fake, 'cwd.txt'), 'utf8')).trim()).toBe(
      repoOf(t),
    );
    expect(await readFile(path.join(t.fake, 'stdin.txt'), 'utf8')).toBe(PROMPT);
    expect(
      (await readFile(path.join(t.fake, 'args.txt'), 'utf8'))
        .trim()
        .split('\n'),
    ).toEqual(['run', '--auto', '--format', 'json']);
    const env = await readFile(path.join(t.fake, 'env.txt'), 'utf8');
    expect(env).toContain('FACTORYDECK_JOB_ID=7\n');
    expect(env).toContain('FACTORYDECK_RUN_ID=41\n');
    expect((await stop(t)).stdout).toContain('#12 widgets (build): succeeded');
  });

  it('fails with the exit code and the last line of standard error, masked and cut', async () => {
    const secret = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789';
    await opencodeJob(
      [
        line(textPart('Half way')),
        `echo "token ${secret} ${'x'.repeat(300)}" >&2`,
        'exit 3',
      ].join('\n'),
    );
    const completion = (await completed(t)) as {
      outcome: string;
      exitCode: number;
      failure: string;
    };
    expect(completion.outcome).toBe('failed');
    expect(completion.exitCode).toBe(3);
    expect(completion.failure).toMatch(/^OpenCode exited with code 3: token /);
    expect(completion.failure).not.toContain('abcdefghijklmnop');
    expect(completion.failure.length).toBe(
      'OpenCode exited with code 3: '.length + 200,
    );
    expect(completion.failure.endsWith('…')).toBe(true);
  });

  it('fails with the exit code alone when standard error is empty', async () => {
    await opencodeJob('exit 2');
    expect(((await completed(t)) as { failure: string }).failure).toBe(
      'OpenCode exited with code 2',
    );
  });

  it('fails an OpenCode killed by a signal the runner did not send, with its name', async () => {
    await opencodeJob('kill -KILL $$');
    const completion = (await completed(t)) as {
      outcome: string;
      exitCode: number | null;
      result: string | null;
      failure: string;
    };
    expect(completion.outcome).toBe('failed');
    expect(completion.exitCode).toBeNull();
    expect(completion.failure).toBe('OpenCode was stopped by SIGKILL');
  });

  it('keeps no session id when the stream carries none', async () => {
    await opencodeJob(`${line(textPart('Done', null))}\nexit 0`);
    expect(await completed(t)).not.toHaveProperty('sessionId');
  });

  it('reports opencode in its heartbeat and claims opencode jobs', async () => {
    t.context.env = { ...t.context.env, PATH: t.bin };
    await opencodeJob('exit 0');
    await completed(t);
    const beat = routesOf(t, BEAT)[0]?.body as { agents: string[] };
    expect(beat.agents).toEqual(['claude-code', 'opencode']);
  });
});
