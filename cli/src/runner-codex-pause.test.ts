import { stat } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RESUME_PROMPT } from './runner/usage-pause.ts';
import {
  LIMIT_MESSAGE,
  NO_TIME_MESSAGE,
  WEEK,
  limits,
  modelLimitMessage,
  tokenCount,
  windowAt,
} from './test/codex-limit-fixtures.ts';
import {
  HIT,
  SESSION_DIR,
  SESSION_FILE,
  THREAD,
  WRITTEN,
  CODEX_RUN,
  exhausted,
  failsOn,
  finishes,
  pausedUntilReset,
  sessionLines,
  startCodex,
  t,
} from './test/codex-pause-fixtures.ts';
import {
  type RUN,
  completed,
  messages,
  passUntil,
  repoOf,
  stop,
} from './test/job-fixtures.ts';
import {
  LABEL,
  RESET,
  PAUSED,
  RESUMED,
  calls,
  nextClaim,
  outcome,
  paused,
  pauses,
  printed,
  prompts,
  resumeTime,
  skipped,
} from './test/pause-fixtures.ts';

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
    await startCodex([failsOn(NO_TIME_MESSAGE)]);
    expect(await completed(t)).toMatchObject({
      outcome: 'failed',
      exitCode: 1,
      failure: 'Codex exited with code 1',
    });
    expect(messages(t)).toEqual([
      'text: Codex started',
      `failure: Stopped: ${NO_TIME_MESSAGE}`,
      'summary: Stopped after 0 turns in 0 s',
    ]);
    expect(pauses(t)).toEqual([]);
  });

  it('fails as today when no session file is found', async () => {
    await exhausted();
    await startCodex([
      failsOn(NO_TIME_MESSAGE, 1, path.join(t.root, 'elsewhere')),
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
