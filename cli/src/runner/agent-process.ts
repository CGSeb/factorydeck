import type { Adapter } from './adapters.ts';
import { readLines } from './lines.ts';
import { type Exit, type Group, startGroup } from './process-group.ts';

export function promptFor(issue: number): string {
  const n = String(issue);
  return `Build issue #${n} with the build-feature skill. Build only issue #${n}; take no other issue of the queue. Nobody is at the terminal: wherever the skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge.`;
}

export interface AgentStart {
  cwd: string;
  env: Record<string, string | undefined>;
  issue: number;
  onLine: (line: string | undefined) => void;
}

export interface Running {
  status: 'started';
  group: Group;
  exited: Promise<Exit>;
  drained: Promise<void>;
  lastErrorLine: () => string;
}

export type Started = Running | { status: 'failed'; error: string };

export async function startAgent(
  adapter: Adapter,
  start: AgentStart,
): Promise<Started> {
  const group = startGroup(adapter.program, [...adapter.args], {
    cwd: start.cwd,
    env: start.env,
    stdout: 'pipe',
  });
  const error = await group.started;
  if (error !== undefined) return { status: 'failed', error: error.message };
  const { stdout, stderr } = group.child;
  if (stdout === null) return { status: 'failed', error: 'no output stream' };
  let errorLine = '';
  const errorsRead =
    stderr === null
      ? Promise.resolve()
      : readLines(stderr, (line) => {
          const trimmed = line?.trim() ?? '';
          if (trimmed !== '') errorLine = trimmed;
        });
  const drained = Promise.all([
    readLines(stdout, start.onLine),
    errorsRead,
  ]).then(() => undefined);
  group.child.stdin?.end(promptFor(start.issue));
  return {
    status: 'started',
    group,
    exited: group.exited,
    drained,
    lastErrorLine: () => errorLine,
  };
}
