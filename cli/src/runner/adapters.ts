import type { AgentEvent } from './agent-event.ts';
import { ClaudeStream } from './claude-stream.ts';
import { CodexStream } from './codex-stream.ts';
import type { PathPlaces } from './paths.ts';

export interface AgentExit {
  succeeded: boolean;
  ms: number;
}

export interface AgentStream {
  readonly busy: boolean;
  readonly result: string | null;
  readonly failedItself: boolean;
  readonly sessionId: string | null;
  eventsOf: (line: string) => AgentEvent[];
  endEvents: (exit: AgentExit) => AgentEvent[];
}

export interface Adapter {
  agent: string;
  program: string;
  name: string;
  args: readonly string[];
  stream: (places: PathPlaces) => AgentStream;
}

export const ADAPTERS: readonly Adapter[] = [
  {
    agent: 'claude-code',
    program: 'claude',
    name: 'Claude Code',
    args: [
      '--print',
      '--verbose',
      '--output-format',
      'stream-json',
      '--dangerously-skip-permissions',
    ],
    stream: (places) => new ClaudeStream(places),
  },
  {
    agent: 'codex',
    program: 'codex',
    name: 'Codex',
    args: [
      'exec',
      '--json',
      '--skip-git-repo-check',
      '--dangerously-bypass-approvals-and-sandbox',
      '-',
    ],
    stream: (places) => new CodexStream(places),
  },
];

export function adapterFor(agent: string): Adapter | undefined {
  return ADAPTERS.find((adapter) => adapter.agent === agent);
}
