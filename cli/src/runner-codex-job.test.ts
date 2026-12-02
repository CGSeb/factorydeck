import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  TURN_DONE,
  command,
  completed as itemCompleted,
  message,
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
  repoOf,
  routesOf,
  start,
  stop,
  stream,
  until,
} from './test/job-fixtures.ts';
import { BEAT } from './test/runner-fixtures.ts';

const t = jobTest();
const MINUTE = 60_000;
const CODEX_RUN = { ...RUN, agent: 'codex' };
const PROMPT =
  'Build issue #12 with the build-feature skill. Build only issue #12; take no other issue of the queue. Nobody is at the terminal: wherever the skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge.';
const THREAD = { type: 'thread.started', thread_id: 'thread-1' };

async function codexJob(script: string): Promise<void> {
  await makeRemote(t);
  await fakeAgent(t, 'codex', script);
  claims(t, [CODEX_RUN]);
  acceptRuns(t);
  void start(t);
}

async function waitReal(ms: number): Promise<void> {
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

describe('factorydeck runner start: a Codex job', () => {
  it('runs Codex on the issue in the clone, maps its stream and sums it up', async () => {
    await makeRemote(t);
    const file = await stream(t, [
      THREAD,
      { type: 'turn.started' },
      started(command('c1', "/bin/bash -lc 'pnpm check'")),
      itemCompleted(command('c1', "/bin/bash -lc 'pnpm check'", 0)),
      itemCompleted({
        id: 'f1',
        type: 'file_change',
        changes: [{ path: path.join(repoOf(t), 'src/app.ts'), kind: 'update' }],
        status: 'completed',
      }),
      itemCompleted(message('m1', ' Issue #12 is reviewable. ')),
      TURN_DONE,
    ]);
    await fakeAgent(
      t,
      'codex',
      `wait_for go\ncat "${file}"\necho 'a warning' >&2\nexit 0`,
    );
    claims(t, [CODEX_RUN]);
    acceptRuns(t);
    void start(t);
    await until(async () =>
      expect(await exists(path.join(t.fake, 'stdin.txt'))).toBe(true),
    );
    t.clock.advance(4 * MINUTE + 5000);
    await open(t, 'go');
    expect(await completed(t)).toEqual({
      outcome: 'succeeded',
      exitCode: 0,
      result: 'Issue #12 is reviewable.',
      failure: null,
    });
    expect(messages(t)).toEqual([
      'text: Codex started',
      'action: Run pnpm check',
      'action: Edit repo/src/app.ts',
      'text: Issue #12 is reviewable.',
      'summary: Finished after 1 turn in 4 min',
    ]);
    expect((await readFile(path.join(t.fake, 'cwd.txt'), 'utf8')).trim()).toBe(
      repoOf(t),
    );
    expect(await readFile(path.join(t.fake, 'stdin.txt'), 'utf8')).toBe(PROMPT);
    expect(
      (await readFile(path.join(t.fake, 'args.txt'), 'utf8'))
        .trim()
        .split('\n'),
    ).toEqual([
      'exec',
      '--json',
      '--skip-git-repo-check',
      '--dangerously-bypass-approvals-and-sandbox',
      '-',
    ]);
    const env = await readFile(path.join(t.fake, 'env.txt'), 'utf8');
    expect(env).toContain('FACTORYDECK_JOB_ID=7\n');
    expect(env).toContain('FACTORYDECK_RUN_ID=41\n');
    expect((await stop(t)).stdout).toContain('#12 widgets: succeeded');
  });

  it('fails with the exit code and the last line of standard error, masked and cut', async () => {
    const secret = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789';
    await codexJob(
      [
        line(THREAD),
        line(TURN_DONE),
        line(TURN_DONE),
        'echo "first error" >&2',
        `echo "token ${secret} ${'x'.repeat(300)}" >&2`,
        'echo "   " >&2',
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
    expect(completion.failure).toMatch(/^Codex exited with code 3: token /);
    expect(completion.failure).not.toContain('abcdefghijklmnop');
    expect(completion.failure.length).toBe(
      'Codex exited with code 3: '.length + 200,
    );
    expect(completion.failure.endsWith('…')).toBe(true);
    expect(messages(t)).toEqual([
      'text: Codex started',
      'summary: Stopped after 2 turns in 0 s',
    ]);
  });

  it.each([
    [
      { type: 'turn.failed', error: { message: 'Quota exceeded' } },
      'Stopped: Quota exceeded',
    ],
    [
      { type: 'error', message: 'Reconnecting failed' },
      'Error: Reconnecting failed',
    ],
  ])(
    'leaves standard error out when the stream said why it stopped: %j',
    async (record, event) => {
      await codexJob(
        [line(THREAD), line(record), 'echo "panic" >&2', 'exit 1'].join('\n'),
      );
      expect(((await completed(t)) as { failure: string }).failure).toBe(
        'Codex exited with code 1',
      );
      expect(messages(t)).toEqual([
        'text: Codex started',
        `failure: ${event}`,
        'summary: Stopped after 0 turns in 0 s',
      ]);
    },
  );

  it('fails with the exit code alone when standard error is empty', async () => {
    await codexJob(`${line(THREAD)}\nexit 2`);
    expect(((await completed(t)) as { failure: string }).failure).toBe(
      'Codex exited with code 2',
    );
  });

  it('fails a Codex killed by a signal the runner did not send, with its name', async () => {
    await codexJob(
      [
        line(THREAD),
        line(itemCompleted(message('m', 'Half way'))),
        'kill -KILL $$',
      ].join('\n'),
    );
    expect(await completed(t)).toEqual({
      outcome: 'failed',
      exitCode: null,
      result: 'Half way',
      failure: 'Codex was stopped by SIGKILL',
    });
    expect(messages(t).at(-1)).toBe('summary: Stopped after 0 turns in 0 s');
  });

  it('gives no event for a line over 16 MB and reads on', async () => {
    await codexJob(
      [
        line(THREAD),
        `head -c ${String(16 * 1024 * 1024 + 1)} /dev/zero | tr '\\0' a`,
        'echo',
        `head -c ${String(16 * 1024 * 1024)} /dev/zero | tr '\\0' b`,
        'echo',
        line(itemCompleted(message('m', 'After the long line'))),
        'exit 0',
      ].join('\n'),
    );
    expect(((await completed(t)) as { outcome: string }).outcome).toBe(
      'succeeded',
    );
    expect(messages(t)).toEqual([
      'text: Codex started',
      'text: After the long line',
      'summary: Finished after 0 turns in 0 s',
    ]);
  }, 30_000);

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
    await until(() => expect(messages(t)).toEqual(['text: Codex started']));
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
    await until(() =>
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

  it('sends no summary when the run is cancelled', async () => {
    await codexJob(
      [
        line(THREAD),
        line(TURN_DONE),
        line(itemCompleted(message('m', 'Working'))),
        'wait_for never',
      ].join('\n'),
    );
    await until(() =>
      expect(messages(t)).toEqual(['text: Codex started', 'text: Working']),
    );
    t.cancel = [CODEX_RUN.id];
    expect(await completed(t)).toEqual({
      outcome: 'cancelled',
      exitCode: null,
      result: 'Working',
      failure: null,
    });
    expect(messages(t)).toEqual(['text: Codex started', 'text: Working']);
  });

  it('reports codex in its heartbeat and claims codex jobs', async () => {
    await codexJob('exit 0');
    await completed(t);
    const beat = routesOf(t, BEAT)[0]?.body as { agents: string[] };
    expect(beat.agents).toEqual(['claude-code', 'codex']);
  });
});
