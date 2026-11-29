import { appendFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import type { Context, Output } from '../context.ts';
import { writeAtomically } from '../credentials.ts';
import { homeFile } from '../home.ts';
import { serverOrigin } from '../origin.ts';
import { releaseLock, takeLock } from './lock.ts';
import { backgroundArguments, pushLocked } from './push.ts';
import { type PushState, markPending, readState } from './state.ts';

export const HOOK_FLAG = '--hook';
export const WINDOW_MS = 30_000;
export const LOG_LINES = 1000;

const EXIT_OK = 0;

interface Target {
  only: string | undefined;
}

function pushTarget(argv: string[]): Target | undefined {
  const { values, positionals } = parseArgs({
    args: argv,
    options: { server: { type: 'string' } },
    allowPositionals: true,
    strict: false,
  });
  if (positionals[0] !== 'push') return undefined;
  const server = values['server'];
  if (server === undefined) return { only: undefined };
  if (typeof server !== 'string') return undefined;
  const origin = serverOrigin(server);
  return origin === undefined ? undefined : { only: origin };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function stamp(context: Context): string {
  return new Date(context.now()).toISOString();
}

export function pushLogPath(context: Context): string {
  return homeFile(context, 'push.log');
}

async function appendLine(file: string, line: string): Promise<void> {
  try {
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await appendFile(file, `${line}\n`, { encoding: 'utf8', mode: 0o600 });
  } catch {
    return;
  }
}

async function trimLog(file: string): Promise<void> {
  const text = await readFile(file, 'utf8').catch(() => '');
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  if (lines.length <= LOG_LINES) return;
  const kept = `${lines.slice(-LOG_LINES).join('\n')}\n`;
  await writeAtomically(file, kept).catch(() => undefined);
}

interface LogOutput {
  output: Output;
  flushed: () => Promise<void>;
}

function logOutput(context: Context, file: string): LogOutput {
  let chain = Promise.resolve();
  const writer =
    (prefix: string) =>
    (line: string): void => {
      const text = `${stamp(context)} ${prefix}${line}`;
      chain = chain.then(() => appendLine(file, text));
    };
  return {
    output: { out: writer(''), err: writer('error: '), terminal: false },
    flushed: () => chain,
  };
}

export function windowLeft(state: PushState, now: number): number {
  const started = Date.parse(state.lastPush?.startedAt ?? '');
  if (Number.isNaN(started)) return 0;
  const elapsed = now - started;
  if (elapsed < 0) return 0;
  return Math.max(0, WINDOW_MS - elapsed);
}

async function runOnce(
  only: string | undefined,
  context: Context,
  file: string,
): Promise<boolean> {
  const log = logOutput(context, file);
  let ran = true;
  try {
    await pushLocked(only, { ...context, output: log.output });
  } catch (error) {
    log.output.err(messageOf(error));
    ran = false;
  }
  await log.flushed();
  await trimLog(file);
  return ran;
}

async function holdAndPush(
  only: string | undefined,
  context: Context,
  lock: string,
): Promise<void> {
  const statePath = homeFile(context, 'state.json');
  const file = pushLogPath(context);
  let asked = true;
  for (;;) {
    const state = await readState(statePath);
    if (!asked && state.pendingSince === null) {
      await releaseLock(lock);
      const after = await readState(statePath);
      if (after.pendingSince === null || !(await takeLock(lock))) return;
      continue;
    }
    const wait = windowLeft(state, context.now());
    if (wait > 0) {
      if (asked) await markPending(statePath, stamp(context));
      await context.sleep(wait);
      continue;
    }
    asked = false;
    if (!(await runOnce(only, context, file))) return;
  }
}

const PENDING_TRIES = 5;

async function leavePending(context: Context, lock: string): Promise<boolean> {
  const statePath = homeFile(context, 'state.json');
  for (let tries = 0; tries < PENDING_TRIES; tries += 1) {
    await markPending(statePath, stamp(context));
    if (await takeLock(lock)) return true;
    if ((await readState(statePath)).pendingSince !== null) return false;
  }
  return false;
}

async function backgroundRun(
  only: string | undefined,
  context: Context,
): Promise<void> {
  const lock = homeFile(context, 'push.lock');
  if (!(await takeLock(lock)) && !(await leavePending(context, lock))) return;
  try {
    await holdAndPush(only, context, lock);
  } finally {
    await releaseLock(lock);
  }
}

export async function backgroundPush(
  argv: string[],
  context: Context,
): Promise<number> {
  const target = pushTarget(argv);
  if (target === undefined) return EXIT_OK;
  try {
    await backgroundRun(target.only, context);
  } catch (error) {
    await appendLine(
      pushLogPath(context),
      `${stamp(context)} error: ${messageOf(error)}`,
    );
  }
  return EXIT_OK;
}

async function startPush(
  only: string | undefined,
  context: Context,
): Promise<void> {
  try {
    await context.startBackground(backgroundArguments(only));
  } catch (error) {
    await appendLine(
      pushLogPath(context),
      `${stamp(context)} Could not start the push: ${messageOf(error)}`,
    );
  }
}

export async function hookPush(
  argv: string[],
  context: Context,
): Promise<number> {
  const target = pushTarget(argv);
  if (target !== undefined) await startPush(target.only, context);
  await context.drainInput().catch(() => undefined);
  return EXIT_OK;
}
