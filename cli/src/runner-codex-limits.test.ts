import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CHUNK_BYTES,
  type CodexLimitQuery,
  codexHomeOf,
  codexLimit,
  linesFromEnd,
  sessionFileOf,
  usageLimitKind,
} from './runner/codex-limits.ts';
import {
  FIVE_HOURS,
  THREAD_ID,
  WEEK,
  limits,
  otherLine,
  tokenCount,
  windowAt,
} from './test/codex-limit-fixtures.ts';

const START = Date.UTC(2026, 0, 2, 3, 0, 0);
const EXIT = Date.UTC(2026, 0, 2, 3, 30, 0);
const RESET = Date.UTC(2026, 0, 2, 8, 0, 0);
const LATER = Date.UTC(2026, 0, 9, 8, 0, 0);

let home = '';

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), 'factorydeck-codex-'));
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

async function session(
  lines: string[],
  name = `rollout-2026-01-02T03-00-00-${THREAD_ID}.jsonl`,
  folder = '2026/01/02',
): Promise<string> {
  const dir = path.join(home, 'sessions', folder);
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, name);
  await writeFile(file, lines.join('\n'));
  return file;
}

function query(changes: Partial<CodexLimitQuery> = {}): CodexLimitQuery {
  return {
    codexHome: home,
    threadId: THREAD_ID,
    kind: 'account',
    message: '',
    startedAt: START,
    exitedAt: EXIT,
    ...changes,
  };
}

async function noticeOf(
  lines: string[],
  changes: Partial<CodexLimitQuery> = {},
): Promise<string | undefined> {
  await session(lines);
  return (await codexLimit(query(changes)))?.notice.message;
}

describe('a Codex usage limit message', () => {
  it.each([
    "You've hit your usage limit. Try again at 8:00 AM.",
    'You’ve hit your usage limit. Try again later.',
    'You’ve hit your usage limit. Upgrade to Plus to continue using Codex (https://chatgpt.com/explore/plus), or try again at Jan 3rd, 2026 8:00 AM.',
  ])('is an account limit: %s', (message) => {
    expect(usageLimitKind(message)).toBe('account');
  });

  it('is a per-model limit when it names the model', () => {
    expect(
      usageLimitKind(
        'You’ve hit your usage limit for GPT-5-Codex. Switch to another model now, or try again later.',
      ),
    ).toBe('model');
  });

  it.each([
    'Quota exceeded. Check your plan and billing details.',
    'You hit your spend cap set in your workspace. Increase your spend cap to continue.',
    'Your workspace is out of credits. Add credits to continue.',
    'exceeded retry limit, last status: 429 Too Many Requests',
    'unexpected status 401 Unauthorized: Missing bearer or basic authentication in header',
    'You have hit your usage limit.',
    '',
  ])('is not a usage limit: %s', (message) => {
    expect(usageLimitKind(message)).toBeUndefined();
  });
});

describe('the Codex home', () => {
  const repo = '/work/acme/repo';

  it.each([
    [{}, '/home/ada/.codex'],
    [{ CODEX_HOME: '' }, '/home/ada/.codex'],
    [{ CODEX_HOME: '/opt/codex' }, '/opt/codex'],
    [{ CODEX_HOME: 'conf/codex' }, '/work/acme/repo/conf/codex'],
    [{ CODEX_HOME: '../codex' }, '/work/acme/codex'],
    [{ CODEX_HOME: '~/codex' }, '/work/acme/repo/~/codex'],
    [{ CODEX_HOME: ' /opt/codex ' }, '/work/acme/repo/ /opt/codex '],
  ])('is read as Codex reads it from %j', (env, expected) => {
    expect(codexHomeOf(env, repo, '/home/ada')).toBe(expected);
  });
});

describe('the session file of a Codex thread', () => {
  it('is the most recently modified rollout file of the thread, in any folder', async () => {
    const old = await session(['a'], undefined, '2026/01/01');
    const recent = await session(
      ['b'],
      `rollout-2026-01-02T05-00-00-${THREAD_ID}_resumed.jsonl`,
    );
    await session(['c'], `rollout-2026-01-02T06-00-00-${THREAD_ID}.jsonl.zst`);
    await session(['d'], 'rollout-2026-01-02T07-00-00-other-thread.jsonl');
    await session(['e'], `history-${THREAD_ID}.jsonl`);
    await utimes(old, new Date(START), new Date(START));
    await utimes(recent, new Date(EXIT), new Date(EXIT));
    expect(await sessionFileOf(home, THREAD_ID)).toBe(recent);
    await utimes(old, new Date(RESET), new Date(RESET));
    expect(await sessionFileOf(home, THREAD_ID)).toBe(old);
  });

  it('is none when no file matches', async () => {
    await session(['a'], 'rollout-2026-01-02T07-00-00-other-thread.jsonl');
    expect(await sessionFileOf(home, THREAD_ID)).toBeUndefined();
  });

  it('gives no limit when the sessions folder is missing or unreadable', async () => {
    expect(await codexLimit(query())).toBeUndefined();
    await writeFile(path.join(home, 'sessions'), 'not a folder');
    expect(await codexLimit(query())).toBeUndefined();
  });
});

describe('reading a session file from its end', () => {
  async function linesOf(file: string): Promise<string[]> {
    const lines: string[] = [];
    for await (const line of linesFromEnd(file)) lines.push(line);
    return lines;
  }

  it('gives every line, last first, across chunks and multi-byte characters', async () => {
    const long = `${'é'.repeat(CHUNK_BYTES)}x`;
    const lines = ['first', long, 'é'.repeat(3), '', 'last'];
    const file = await session(lines);
    expect(await linesOf(file)).toEqual(lines.toReversed());
  });

  it('gives one empty line for an empty file', async () => {
    expect(await linesOf(await session([]))).toEqual(['']);
  });
});

describe('the reset time of a Codex usage limit', () => {
  it('is the latest reset of the exhausted windows of the last token count', async () => {
    const lines = [
      tokenCount(START, limits(windowAt(LATER, WEEK))),
      tokenCount(
        START + 1000,
        limits(windowAt(RESET, FIVE_HOURS), windowAt(LATER, WEEK, 40)),
      ),
    ];
    await session(lines);
    expect(await codexLimit(query())).toEqual({
      resetsAt: RESET,
      notice: {
        kind: 'notice',
        message: 'Hit the 5-hour rate limit, resets at 2026-01-02 08:00 UTC',
      },
    });
  });

  it('names the weekly window, and the longer window when both reset at once', async () => {
    expect(
      await noticeOf([
        tokenCount(
          START,
          limits(windowAt(RESET, FIVE_HOURS), windowAt(RESET, WEEK)),
        ),
      ]),
    ).toBe('Hit the weekly rate limit, resets at 2026-01-02 08:00 UTC');
  });

  it.each([
    [60, 'usage'],
    [null, 'usage'],
    ['300', 'usage'],
  ])('names a window of %j minutes %s', async (minutes, name) => {
    const window = { ...windowAt(RESET), window_minutes: minutes };
    expect(await noticeOf([tokenCount(START, limits(window))])).toBe(
      `Hit the ${name} rate limit, resets at 2026-01-02 08:00 UTC`,
    );
  });

  it('adds the limit name of a per-model limit', async () => {
    const lines = [
      tokenCount(START, limits(windowAt(RESET), null, 'gpt-5-codex')),
    ];
    expect(await noticeOf(lines, { kind: 'model' })).toBe(
      'Hit the 5-hour gpt-5-codex rate limit, resets at 2026-01-02 08:00 UTC',
    );
    expect(await noticeOf(lines)).toBe(
      'Hit the 5-hour rate limit, resets at 2026-01-02 08:00 UTC',
    );
    expect(
      await noticeOf([tokenCount(START, limits(windowAt(RESET)))], {
        kind: 'model',
      }),
    ).toBe('Hit the 5-hour rate limit, resets at 2026-01-02 08:00 UTC');
  });

  it('skips a cut last line and lines that are not token counts with rate limits', async () => {
    const lines = [
      tokenCount(START, limits(windowAt(RESET))),
      tokenCount(START + 1000, null),
      otherLine(START + 2000),
      JSON.stringify({ type: 'event_msg', payload: { type: 'token_count' } }),
      tokenCount(START + 3000, limits(windowAt(LATER))).slice(0, 40),
    ];
    expect((await noticeOf(lines))?.endsWith('2026-01-02 08:00 UTC')).toBe(
      true,
    );
  });

  it('counts only lines written since the process started', async () => {
    const lines = [
      tokenCount(START - 1, limits(windowAt(LATER))),
      tokenCount(START, limits(windowAt(RESET))),
    ];
    expect((await noticeOf(lines))?.endsWith('2026-01-02 08:00 UTC')).toBe(
      true,
    );
    expect(await codexLimit(query({ startedAt: START + 1 }))).toBeUndefined();
  });

  it('skips a token count without a readable timestamp', async () => {
    const undated = JSON.parse(
      tokenCount(START, limits(windowAt(LATER))),
    ) as Record<string, unknown>;
    const lines = [
      tokenCount(START, limits(windowAt(RESET))),
      JSON.stringify({ ...undated, timestamp: 'yesterday' }),
    ];
    expect((await noticeOf(lines))?.endsWith('2026-01-02 08:00 UTC')).toBe(
      true,
    );
  });

  it.each([
    ['used below 100', windowAt(RESET, FIVE_HOURS, 99.9)],
    ['used not a number', windowAt(RESET, FIVE_HOURS, '100')],
    ['no reset', { used_percent: 100, window_minutes: FIVE_HOURS }],
    ['reset not a number', { ...windowAt(RESET), resets_at: '1767340800' }],
    ['reset at the exit', windowAt(EXIT)],
    ['reset before the exit', windowAt(START)],
    ['reset out of range', { ...windowAt(RESET), resets_at: 1e15 }],
  ])('ignores a window with %s', async (_case, window) => {
    expect(await noticeOf([tokenCount(START, limits(window))])).toBeUndefined();
  });

  it('counts a window used over 100 %', async () => {
    const window = windowAt(RESET, FIVE_HOURS, 120);
    expect(await noticeOf([tokenCount(START, limits(window))])).toBeDefined();
  });

  it('gives no limit for an empty file or no exhausted window', async () => {
    expect(await noticeOf([])).toBeUndefined();
    expect(
      await noticeOf([tokenCount(START, limits(null, null))]),
    ).toBeUndefined();
  });
});

describe('a token count without a window', () => {
  it('is skipped for the line before it', async () => {
    const lines = [
      tokenCount(START, limits(windowAt(RESET))),
      tokenCount(START + 1000, limits(null, null)),
    ];
    expect((await noticeOf(lines))?.endsWith('2026-01-02 08:00 UTC')).toBe(
      true,
    );
  });

  it('is never searched before the start of the process', async () => {
    const lines = [
      tokenCount(START - 1, limits(windowAt(RESET))),
      tokenCount(START + 1000, limits(null, null)),
    ];
    expect(await noticeOf(lines)).toBeUndefined();
  });

  it('gives the reset time of the message when the snapshot has none', async () => {
    const at = new Date(EXIT);
    const message = `try again at ${String(at.getHours() % 12 || 12)}:${String(at.getMinutes() + 1).padStart(2, '0')} ${at.getHours() < 12 ? 'AM' : 'PM'}.`;
    await session([tokenCount(START, limits(windowAt(RESET, FIVE_HOURS, 63)))]);
    expect((await codexLimit(query({ message })))?.notice.message).toMatch(
      /^Hit the usage rate limit, resets at /,
    );
  });
});
