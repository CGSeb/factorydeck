import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect } from 'vitest';
import {
  type ClaimedRunBody,
  type JobTest,
  RUN,
  acceptRuns,
  claims,
  completed,
  fakeAgent,
  line,
  makeRemote,
  passUntil,
  routesOf,
  start,
  text,
} from './job-fixtures.ts';
import { BEAT, CLAIM } from './runner-fixtures.ts';

export const MINUTE = 60_000;
export const RESET = Date.UTC(2026, 0, 2, 5, 0, 0);
export const LATER = Date.UTC(2026, 0, 2, 9, 0, 0);
export const LABEL = '#12 widgets (build)';
export const PAUSE = `POST /api/cli/runner/runs/${String(RUN.id)}/pause`;
export const HIT =
  'notice: Hit the 5-hour rate limit, resets at 2026-01-02 05:00 UTC';
export const PAUSED = 'notice: Paused until 2026-01-02 05:00 UTC';
export const RESUMED = 'notice: Resumed after the usage limit reset';
export const STOPPED = 'summary: Stopped (success) after 3 turns in 4 s';

export function session(id: string): string {
  return line({ type: 'system', subtype: 'init', session_id: id });
}

export function limit(
  status: string,
  resetsAt: number | undefined,
  type = 'five_hour',
): string {
  return line({
    type: 'rate_limit_event',
    rate_limit_info: {
      status,
      rateLimitType: type,
      ...(resetsAt === undefined ? {} : { resetsAt: resetsAt / 1000 }),
    },
  });
}

const errorResult = line({
  type: 'result',
  subtype: 'success',
  is_error: true,
  result: 'Usage limit reached',
  num_turns: 3,
  duration_ms: 4000,
});

export const finished = [
  text('Done'),
  line({
    type: 'result',
    subtype: 'success',
    result: 'Built',
    num_turns: 2,
    duration_ms: 1000,
  }),
  'exit 0',
].join('\n');

export function rejectedAt(
  reset: number,
  id = 'session-1',
  type = 'five_hour',
): string {
  return [
    session(id),
    text('Working'),
    limit('rejected', reset, type),
    errorResult,
    'exit 1',
  ].join('\n');
}

export function agentCalls(t: JobTest, ...calls: string[]): Promise<void> {
  return programCalls(t, 'claude', calls);
}

export async function programCalls(
  t: JobTest,
  program: string,
  calls: string[],
): Promise<void> {
  await fakeAgent(
    t,
    program,
    [
      'printf "%s\\n" "$*" >> "$FAKE_DIR/calls.txt"',
      'cat "$FAKE_DIR/stdin.txt" >> "$FAKE_DIR/prompts.txt"',
      'echo >> "$FAKE_DIR/prompts.txt"',
      'n=$(($(wc -l < "$FAKE_DIR/calls.txt")))',
      'case $n in',
      ...calls.map((body, index) => `${String(index + 1)})\n${body}\n;;`),
      '*) exit 0 ;;',
      'esac',
    ].join('\n'),
  );
}

async function linesOf(t: JobTest, name: string): Promise<string[]> {
  const file = await readFile(path.join(t.fake, name), 'utf8');
  return file.trim().split('\n');
}

export function calls(t: JobTest): Promise<string[]> {
  return linesOf(t, 'calls.txt');
}

export function prompts(t: JobTest): Promise<string[]> {
  return linesOf(t, 'prompts.txt');
}

export function pauses(t: JobTest): unknown[] {
  return routesOf(t, PAUSE).map((received) => received.body);
}

export function acceptPauses(t: JobTest): void {
  t.server.route(PAUSE, () => ({ status: 200, body: {} }));
}

export function printed(t: JobTest): string[] {
  return t.context.stdout.filter((out) => out.startsWith(LABEL));
}

export async function paused(
  t: JobTest,
  time = '2026-01-02 05:00 UTC',
): Promise<void> {
  await passUntil(t, 1000, () =>
    expect(printed(t)).toContain(`${LABEL}: paused until ${time}`),
  );
}

export function skipped(t: JobTest): unknown[] {
  return routesOf(t, CLAIM).map((received) =>
    field(received.body, 'skipAgents'),
  );
}

export async function nextClaim(t: JobTest): Promise<unknown> {
  const before = routesOf(t, CLAIM).length;
  await passUntil(t, 5000, () =>
    expect(routesOf(t, CLAIM).length).toBeGreaterThan(before + 1),
  );
  return skipped(t).at(-1);
}

export async function nextBeatRuns(t: JobTest): Promise<unknown> {
  const before = routesOf(t, BEAT).length;
  await passUntil(t, 30_000, () =>
    expect(routesOf(t, BEAT).length).toBeGreaterThan(before),
  );
  return field(routesOf(t, BEAT).at(-1)?.body, 'runs');
}

export async function startJob(
  t: JobTest,
  bodies: string[],
  {
    runs = [RUN],
    args = [],
  }: { runs?: ClaimedRunBody[]; args?: string[] } = {},
): Promise<void> {
  await makeRemote(t);
  await agentCalls(t, ...bodies);
  claims(t, runs);
  acceptRuns(t, ...runs.map((run) => run.id));
  acceptPauses(t);
  void start(t, args);
}

export async function outcome(t: JobTest, runId = RUN.id): Promise<unknown> {
  return field(await completed(t, runId), 'outcome');
}

export function resumeTime(t: JobTest, at = RESET): void {
  t.clock.advance(at + 30_000 - t.clock.time);
}

export function field(body: unknown, name: string): unknown {
  return typeof body === 'object' && body !== null
    ? Reflect.get(body, name)
    : undefined;
}
