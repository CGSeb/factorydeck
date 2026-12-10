import { stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RESUME_PROMPT } from './runner/usage-pause.ts';
import {
  TURN_DONE,
  completed as itemCompleted,
  message,
} from './test/codex-fixtures.ts';
import {
  LIMIT_MESSAGE,
  WEEK,
  limits,
  modelLimitMessage,
  tokenCount,
  windowAt,
} from './test/codex-limit-fixtures.ts';
import {
  RUN,
  acceptRuns,
  claims,
  completed,
  jobTest,
  line,
  makeRemote,
  messages,
  passUntil,
  repoOf,
  start,
  stop,
  until,
} from './test/job-fixtures.ts';
import {
  LABEL,
  PAUSED,
  RESET,
  RESUMED,
  acceptPauses,
  calls,
  nextClaim,
  outcome,
  paused,
  pauses,
  printed,
  programCalls,
  prompts,
  resumeTime,
  skipped,
} from './test/pause-fixtures.ts';

const t = jobTest();
const CODEX_RUN = { ...RUN, agent: 'codex' };
const THREAD = 'thread-1';
const SESSION_DIR = 'sessions/2026/01/02';
const SESSION_FILE = `rollout-2026-01-02T03-04-05-${THREAD}.jsonl`;
const WRITTEN = RESET - 60_000;
const HIT = 'notice: Hit the 5-hour rate limit, resets at 2026-01-02 05:00 UTC';

function codexHome(): string {
  return path.join(t.root, 'codex-home');
}

function writesSession(name: string, home = '$CODEX_HOME'): string {
  return [
    `mkdir -p "${home}/${SESSION_DIR}"`,
    `cat "$FAKE_DIR/${name}" >> "${home}/${SESSION_DIR}/${SESSION_FILE}"`,
  ].join('\n');
}

async function sessionLines(name: string, lines: string[]): Promise<void> {
  await writeFile(path.join(t.fake, name), `${lines.join('\n')}\n`);
}

async function failsOn(text: string, code = 1, home?: string): Promise<string> {
  await sessionLines('failed.jsonl', [
    JSON.stringify({ type: 'turn.failed', error: { message: text } }),
  ]);
  return [
    line({ type: 'thread.started', thread_id: THREAD }),
    line({ type: 'turn.started' }),
    writesSession('session-1.jsonl', home),
    'cat "$FAKE_DIR/failed.jsonl"',
    `exit ${String(code)}`,
  ].join('\n');
}

const finishes = [
  line({ type: 'thread.started', thread_id: THREAD }),
  line(itemCompleted(message('m1', 'Built'))),
  line(TURN_DONE),
  'exit 0',
].join('\n');

async function startCodex(
  bodies: (string | Promise<string>)[],
  {
    args = [] as string[],
    env = { CODEX_HOME: codexHome() },
    run = CODEX_RUN,
  } = {},
): Promise<void> {
  t.context.env = { ...t.context.env, ...env };
  await makeRemote(t);
  await programCalls(
    t,
    'codex',
    await Promise.all(bodies.map(async (body) => body)),
  );
  claims(t, [run]);
  acceptRuns(t, CODEX_RUN.id);
  acceptPauses(t);
  void start(t, args);
}

async function pausedUntilReset(): Promise<void> {
  await paused(t);
  await until(() =>
    expect(pauses(t)).toEqual([{ until: '2026-01-02T05:00:30.000Z' }]),
  );
}

async function exhausted(window = windowAt(RESET)): Promise<void> {
  await sessionLines('session-1.jsonl', [
    tokenCount(WRITTEN, limits(windowAt(RESET, 300, 40))),
    tokenCount(WRITTEN, limits(window)),
  ]);
}

describe('factorydeck runner start: pausing a Codex job on its usage limit', () => {
  it('pauses a Codex run stopped on its usage limit, then resumes the same thread', async () => {
    await exhausted();
    await startCodex([failsOn(LIMIT_MESSAGE), finishes], {
      args: ['--slots', '2'],
    });
    await paused(t);
    await passUntil(t, 1000, () =>
      expect(messages(t)).toEqual([
        'text: Codex started',
        `failure: Stopped: ${LIMIT_MESSAGE}`,
        expect.stringMatching(/^summary: Stopped after 0 turns in \d+ s$/),
        HIT,
        PAUSED,
      ]),
    );
    expect(await nextClaim(t)).toEqual(['codex']);
    expect(skipped(t)[0]).toBeUndefined();
    resumeTime(t);
    expect(await completed(t)).toEqual({
      outcome: 'succeeded',
      exitCode: 0,
      result: 'Built',
      failure: null,
      sessionId: THREAD,
    });
    expect(pauses(t)).toEqual([
      { until: '2026-01-02T05:00:30.000Z' },
      { until: null },
    ]);
    expect(printed(t)).toEqual([
      `${LABEL}: started`,
      `${LABEL}: paused until 2026-01-02 05:00 UTC`,
      `${LABEL}: resumed`,
      `${LABEL}: succeeded`,
    ]);
    expect(messages(t).slice(5)).toEqual([
      RESUMED,
      'text: Codex started',
      'text: Built',
      expect.stringMatching(/^summary: Finished after 1 turn in \d+ s$/),
    ]);
    const [first, second] = await calls(t);
    expect(first).toBe(
      'exec --json --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox -',
    );
    expect(second).toBe(
      `exec --json --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox resume ${THREAD} -`,
    );
    expect((await prompts(t)).at(-1)).toBe(RESUME_PROMPT);
    expect(await nextClaim(t)).toBeUndefined();
    await stop(t);
  });

  it('resumes with the model and effort of the job, on a straight apostrophe', async () => {
    await exhausted();
    await startCodex(
      [failsOn("You've hit your usage limit. Try again later."), finishes],
      { run: { ...CODEX_RUN, model: 'gpt-5', effort: 'max' } as typeof RUN },
    );
    await paused(t);
    resumeTime(t);
    expect(await outcome(t)).toBe('succeeded');
    expect((await calls(t))[1]).toBe(
      `exec --json --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox --model gpt-5 -c model_reasoning_effort=high resume ${THREAD} -`,
    );
  });

  it('names a per-model limit and blocks no claim', async () => {
    await sessionLines('session-1.jsonl', [
      tokenCount(
        WRITTEN,
        limits(windowAt(RESET - 1000), windowAt(RESET, WEEK), 'gpt-5-codex'),
      ),
    ]);
    await startCodex([failsOn(modelLimitMessage('GPT-5-Codex')), finishes], {
      args: ['--slots', '2'],
    });
    await paused(t);
    await passUntil(t, 1000, () =>
      expect(messages(t)).toContain(
        'notice: Hit the weekly gpt-5-codex rate limit, resets at 2026-01-02 05:00 UTC',
      ),
    );
    await nextClaim(t);
    expect(skipped(t).every((skip) => skip === undefined)).toBe(true);
  });

  it('reads the session in the runner home when CODEX_HOME is empty', async () => {
    await exhausted();
    await startCodex(
      [
        failsOn(LIMIT_MESSAGE, 1, path.join(t.context.homedir, '.codex')),
        finishes,
      ],
      { env: { CODEX_HOME: '' } },
    );
    await pausedUntilReset();
    await passUntil(t, 1000, () => expect(messages(t)).toContain(HIT));
  });

  it('reads a relative CODEX_HOME from the clone', async () => {
    await exhausted();
    await startCodex([failsOn(LIMIT_MESSAGE), finishes], {
      env: { CODEX_HOME: '.codex-home' },
    });
    await pausedUntilReset();
    const file = path.join(repoOf(t), '.codex-home', SESSION_DIR, SESSION_FILE);
    expect((await stat(file)).isFile()).toBe(true);
  });

  it('does not pause a Codex that exited with code 0', async () => {
    await exhausted();
    await startCodex([failsOn(LIMIT_MESSAGE, 0)]);
    expect(await outcome(t)).toBe('succeeded');
    expect(pauses(t)).toEqual([]);
    expect(messages(t).at(-1)).toBe('summary: Finished after 0 turns in 0 s');
  });

  it('fails as today when the session has no exhausted window', async () => {
    await sessionLines('session-1.jsonl', [
      tokenCount(WRITTEN, limits(windowAt(RESET, 300, 80))),
    ]);
    await startCodex([failsOn(LIMIT_MESSAGE)]);
    expect(await completed(t)).toMatchObject({
      outcome: 'failed',
      exitCode: 1,
      failure: 'Codex exited with code 1',
    });
    expect(messages(t)).toEqual([
      'text: Codex started',
      `failure: Stopped: ${LIMIT_MESSAGE}`,
      'summary: Stopped after 0 turns in 0 s',
    ]);
    expect(pauses(t)).toEqual([]);
  });

  it('fails as today when no session file is found', async () => {
    await exhausted();
    await startCodex([
      failsOn(LIMIT_MESSAGE, 1, path.join(t.root, 'elsewhere')),
    ]);
    expect(await outcome(t)).toBe('failed');
    expect(pauses(t)).toEqual([]);
  });

  it.each([
    'Quota exceeded. Check your plan and billing details.',
    'You hit your spend cap set in your workspace. Increase your spend cap to continue.',
    'Your workspace is out of credits. Add credits to continue.',
    'exceeded retry limit, last status: 429 Too Many Requests',
    'unexpected status 401 Unauthorized: Missing bearer authentication',
  ])('never pauses on another failure: %s', async (text) => {
    await exhausted();
    await startCodex([failsOn(text)]);
    expect(await outcome(t)).toBe('failed');
    expect(pauses(t)).toEqual([]);
    expect(messages(t)).not.toContain(HIT);
  });
});
