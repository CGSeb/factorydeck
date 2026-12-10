import { type Adapter, agentArgs } from './adapters.ts';
import type { ModelChoice } from './job-model.ts';
import { readLines } from './lines.ts';
import { type Exit, type Group, startGroup } from './process-group.ts';

export interface AgentStart {
  cwd: string;
  env: Record<string, string | undefined>;
  prompt: string;
  choice: ModelChoice;
  resume?: string;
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
  const args = agentArgs(adapter, start.choice, start.resume);
  const group = startGroup(adapter.program, args, {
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
  group.child.stdin?.end(start.prompt);
  return {
    status: 'started',
    group,
    exited: group.exited,
    drained,
    lastErrorLine: () => errorLine,
  };
}
