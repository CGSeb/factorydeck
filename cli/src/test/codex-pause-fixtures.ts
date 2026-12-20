import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect } from 'vitest';
import {
  TURN_DONE,
  completed as itemCompleted,
  message,
} from './codex-fixtures.ts';
import { limits, tokenCount, windowAt } from './codex-limit-fixtures.ts';
import {
  RUN,
  acceptRuns,
  claims,
  jobTest,
  line,
  makeRemote,
  start,
  until,
} from './job-fixtures.ts';
import {
  RESET,
  acceptPauses,
  paused,
  pauses,
  programCalls,
} from './pause-fixtures.ts';

export const t = jobTest();
export const CODEX_RUN = { ...RUN, agent: 'codex' };
export const THREAD = 'thread-1';
export const SESSION_DIR = 'sessions/2026/01/02';
export const SESSION_FILE = `rollout-2026-01-02T03-04-05-${THREAD}.jsonl`;
export const WRITTEN = RESET - 60_000;
export const EMPTY_LINE = limits(null, null);
export const HIT =
  'notice: Hit the 5-hour rate limit, resets at 2026-01-02 05:00 UTC';

function codexHome(): string {
  return path.join(t.root, 'codex-home');
}

function writesSession(name: string, home = '$CODEX_HOME'): string {
  return [
    `mkdir -p "${home}/${SESSION_DIR}"`,
    `cat "$FAKE_DIR/${name}" >> "${home}/${SESSION_DIR}/${SESSION_FILE}"`,
  ].join('\n');
}

export async function sessionLines(
  name: string,
  lines: string[],
): Promise<void> {
  await writeFile(path.join(t.fake, name), `${lines.join('\n')}\n`);
}

export async function failsOn(
  text: string,
  code = 1,
  home?: string,
): Promise<string> {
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

export const finishes = [
  line({ type: 'thread.started', thread_id: THREAD }),
  line(itemCompleted(message('m1', 'Built'))),
  line(TURN_DONE),
  'exit 0',
].join('\n');

export async function startCodex(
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

export async function pausedUntilReset(): Promise<void> {
  await paused(t);
  await until(() =>
    expect(pauses(t)).toEqual([{ until: '2026-01-02T05:00:30.000Z' }]),
  );
}

export async function exhausted(window = windowAt(RESET)): Promise<void> {
  await sessionLines('session-1.jsonl', [
    tokenCount(WRITTEN, limits(windowAt(RESET, 300, 40))),
    tokenCount(WRITTEN, limits(window)),
  ]);
}
