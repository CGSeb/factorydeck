import type { AgentEvent } from './agent-event.ts';
import { ClaudeStream } from './claude-stream.ts';
import { CodexStream } from './codex-stream.ts';
import type { ModelChoice } from './job-model.ts';
import type { Effort } from '../../../src/team/project-types.ts';
import type { PathPlaces } from './paths.ts';

export interface AgentExit {
  succeeded: boolean;
  ms: number;
}

export interface ProcessEnded {
  code: number | null;
  startedAt: number;
  exitedAt: number;
  env: Record<string, string | undefined>;
}

export interface StreamTurn {
  startedAt: number;
  env: Record<string, string | undefined>;
}

export interface AgentStream {
  readonly busy: boolean;
  readonly result: string | null;
  readonly failedItself: boolean;
  readonly sessionId: string | null;
  readonly limitResetsAt?: number | null;
  readonly claimsBlockedUntil?: number | null;
  eventsOf: (line: string) => AgentEvent[];
  poll?: (turn: StreamTurn) => Promise<AgentEvent[]>;
  settle?: (ended: ProcessEnded) => Promise<void>;
  endEvents: (exit: AgentExit) => AgentEvent[];
}

export interface Adapter {
  agent: string;
  program: string;
  name: string;
  args: readonly string[];
  modelArgs: (choice: ModelChoice) => string[];
  resumeArgs?: (sessionId: string) => string[];
  lastArgs: readonly string[];
  stream: (places: PathPlaces) => AgentStream;
}

function codexEffort(effort: Effort): string {
  return effort === 'xhigh' || effort === 'max' ? 'high' : effort;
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
    modelArgs: ({ model, effort }) => [
      ...(model === null ? [] : ['--model', model]),
      ...(effort === null ? [] : ['--effort', effort]),
    ],
    resumeArgs: (sessionId) => ['--resume', sessionId],
    lastArgs: [],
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
    ],
    modelArgs: ({ model, effort }) => [
      ...(model === null ? [] : ['--model', model]),
      ...(effort === null
        ? []
        : ['-c', `model_reasoning_effort=${codexEffort(effort)}`]),
    ],
    resumeArgs: (sessionId) => ['resume', sessionId],
    lastArgs: ['-'],
    stream: (places) => new CodexStream(places),
  },
];

export function agentArgs(
  adapter: Adapter,
  choice: ModelChoice,
  resume?: string,
): string[] {
  const resumeArgs =
    resume === undefined ? [] : (adapter.resumeArgs?.(resume) ?? []);
  return [
    ...adapter.args,
    ...adapter.modelArgs(choice),
    ...resumeArgs,
    ...adapter.lastArgs,
  ];
}

export function adapterFor(agent: string): Adapter | undefined {
  return ADAPTERS.find((adapter) => adapter.agent === agent);
}
