import { createInterface } from 'node:readline';
import { type Exit, type Group, startGroup } from './process-group.ts';

export const CLAUDE_ARGS = [
  '--print',
  '--verbose',
  '--output-format',
  'stream-json',
  '--dangerously-skip-permissions',
];

export function promptFor(issue: number): string {
  const n = String(issue);
  return `Build issue #${n} with the build-feature skill. Build only issue #${n}; take no other issue of the queue. Nobody is at the terminal: wherever the skill asks the person, follow its steps for when the person is not there, and do not wait for a person to merge.`;
}

export interface AgentStart {
  cwd: string;
  env: Record<string, string | undefined>;
  issue: number;
  onLine: (line: string) => void;
}

export type Started =
  | {
      status: 'started';
      group: Group;
      exited: Promise<Exit>;
      drained: Promise<void>;
    }
  | { status: 'failed'; error: string };

export async function startClaude(start: AgentStart): Promise<Started> {
  const group = startGroup('claude', CLAUDE_ARGS, {
    cwd: start.cwd,
    env: start.env,
    stdout: 'pipe',
  });
  const error = await group.started;
  if (error !== undefined) return { status: 'failed', error: error.message };
  const { stdout } = group.child;
  if (stdout === null) return { status: 'failed', error: 'no output stream' };
  group.child.stderr?.resume();
  const lines = createInterface({ input: stdout, crlfDelay: Infinity });
  lines.on('line', start.onLine);
  const drained = new Promise<void>((resolve) => lines.once('close', resolve));
  group.child.stdin?.end(promptFor(start.issue));
  return { status: 'started', group, exited: group.exited, drained };
}
