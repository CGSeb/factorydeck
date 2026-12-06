import type { EventQueue } from './event-queue.ts';
import type { Sleep } from './process-group.ts';
import {
  DOWN_WAIT_MS,
  type Removal,
  type StackStart,
  dockerReady,
  removalFailure,
  removeWithin,
  stackName,
  startStack,
} from './stack.ts';
import { readStackConfig } from './stack-config.ts';
import { recordStack, stackRecords } from './stack-records.ts';
import type { Workspace } from './workspace.ts';

export interface StackHooks {
  runId: number;
  deps: {
    cliHome: string;
    origin: string;
    env: Record<string, string | undefined>;
    sleep: Sleep;
    now: () => number;
  };
  signal: AbortSignal;
  queue: EventQueue;
  pump: (signal: AbortSignal) => Promise<void>;
  started: (removal: Removal) => void;
}

export async function prepareStack(
  workspace: Workspace,
  hooks: StackHooks,
): Promise<StackStart> {
  const read = await readStackConfig(workspace.repo);
  if (read.status === 'none') return { status: 'ok', env: {} };
  if (read.status === 'failed') return read;
  const { env, sleep, now } = hooks.deps;
  const place = { cwd: workspace.repo, env, signal: hooks.signal, sleep, now };
  const ready = await dockerReady(place);
  if (ready !== undefined) return ready;
  const { stack } = read;
  const message = `Start the test stack (${stack.file})`;
  hooks.queue.add({ kind: 'action', message }, new Date(now()).toISOString());
  const name = stackName(hooks.runId);
  const records = stackRecords(hooks.deps.cliHome, hooks.deps.origin);
  await recordStack(records, name);
  hooks.started({
    name,
    cwd: workspace.project,
    env,
    sleep,
    records,
  });
  const watching = new AbortController();
  const pumping = hooks.pump(watching.signal);
  const started = await startStack(stack, name, place);
  watching.abort();
  await pumping;
  return started;
}

export async function removeStack(
  removal: Removal | undefined,
  cut: AbortSignal,
  label: string,
  err: (line: string) => void,
): Promise<void> {
  if (removal === undefined) return;
  const removed = await removeWithin(removal, DOWN_WAIT_MS, cut);
  const reason = removalFailure(removed);
  if (reason !== undefined) {
    err(`${label}: could not remove the test stack: ${reason}`);
  }
}
