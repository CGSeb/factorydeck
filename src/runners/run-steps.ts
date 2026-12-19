import { codexTaskDescription } from '../ingest/codex-task-name.ts';
import { type WorkflowRules, workItemReference } from '../roles/config.ts';

export const STEP_KINDS = [
  'agent',
  'stack',
  'subagent',
  'paused',
  'resumed',
  'ended',
] as const;

export type StepKind = (typeof STEP_KINDS)[number];

export interface RunStep {
  kind: StepKind;
  label: string;
  role: string | null;
  workItem: string | null;
}

export interface StepSource {
  kind: string;
  message: string;
}

export const SUBAGENT_LABEL = 'subagent';
const SUBAGENT_ACTION = 'Start a subagent:';
const CUT = '…';

function runnerStep(kind: StepKind, label: string): RunStep {
  return { kind, label, role: null, workItem: null };
}

export function subagentDescription(message: string): string {
  const rest = message.slice(SUBAGENT_ACTION.length).trim();
  return rest.endsWith(CUT) ? rest.slice(0, -CUT.length).trim() : rest;
}

function roleNamed(rules: WorkflowRules, description: string): string | null {
  const rule = rules.roles.find(
    ({ description: pattern, agentType }) =>
      agentType === undefined &&
      pattern !== undefined &&
      pattern.test(description),
  );
  return rule?.name ?? null;
}

function workItemNamed(
  rules: WorkflowRules,
  description: string,
): string | null {
  for (const { from, pattern } of rules.workItems) {
    if (from !== 'description') continue;
    const value = workItemReference(pattern.exec(description)?.[1]);
    if (value !== null) return value;
  }
  return null;
}

export function isSubagentStart({ kind, message }: StepSource): boolean {
  return (
    kind === 'action' &&
    (message.startsWith(`${SUBAGENT_ACTION} `) || message === SUBAGENT_ACTION)
  );
}

function subagentStep(
  rules: WorkflowRules,
  message: string,
  jobIssue: string,
): RunStep {
  const name = subagentDescription(message);
  if (name === '') return runnerStep('subagent', SUBAGENT_LABEL);
  const description = codexTaskDescription(name, jobIssue);
  const role = roleNamed(rules, description);
  return {
    kind: 'subagent',
    label: role ?? SUBAGENT_LABEL,
    role,
    workItem: workItemNamed(rules, description),
  };
}

function plainStep({ kind, message }: StepSource): RunStep | null {
  if (
    kind === 'text' &&
    (message.startsWith('Claude Code started with ') ||
      message === 'Codex started')
  ) {
    return runnerStep('agent', 'Agent started');
  }
  if (kind === 'action' && message.startsWith('Start the test stack (')) {
    return runnerStep('stack', 'Test stack');
  }
  return null;
}

function laterStep({ kind, message }: StepSource): RunStep | null {
  if (kind === 'notice' && message.startsWith('Paused until ')) {
    return runnerStep('paused', 'Paused');
  }
  if (kind === 'notice' && message === 'Resumed after the usage limit reset') {
    return runnerStep('resumed', 'Resumed');
  }
  if (kind === 'summary') return runnerStep('ended', 'Ended');
  return null;
}

export function stepOf(
  event: StepSource,
  rules: WorkflowRules,
  jobIssue: string,
): RunStep | null {
  const plain = plainStep(event);
  if (plain !== null) return plain;
  if (isSubagentStart(event)) {
    return subagentStep(rules, event.message, jobIssue);
  }
  return laterStep(event);
}
