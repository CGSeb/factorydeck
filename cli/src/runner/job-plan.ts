import { isClaimedRoleAgents } from '../../../src/runners/role-agents.ts';
import { type Adapter, adapterFor } from './adapters.ts';
import { type Task, taskOf } from './job-kinds.ts';
import { type ModelChoice, modelChoiceOf } from './job-model.ts';

export interface ClaimedRun {
  id: number;
  jobId: number;
  attempt: number;
  project: { slug: string; remote: string };
  issue?: unknown;
  reference?: unknown;
  tracker?: unknown;
  agent: string;
  kind: string;
  issueKind?: unknown;
  commentUrl?: unknown;
  pullRequest?: unknown;
  model?: unknown;
  effort?: unknown;
  roleAgents?: unknown;
  offeredAgents: readonly string[];
}

export interface Plan {
  task: Task;
  adapter: Adapter;
  choice: ModelChoice;
  roleAgents: string[];
}

export type PlanRead =
  { status: 'ok'; plan: Plan } | { status: 'failed'; failure: string };

export function planOf(run: ClaimedRun): PlanRead {
  const read = taskOf({ ...run, remote: run.project.remote });
  if (read.status === 'failed') return read;
  const adapter = adapterFor(run.agent);
  if (adapter === undefined) {
    return { status: 'failed', failure: `No adapter for ${run.agent}` };
  }
  const chosen = modelChoiceOf(run);
  if (chosen.status === 'failed') return chosen;
  const roleAgents = run.roleAgents === undefined ? [] : run.roleAgents;
  if (
    !isClaimedRoleAgents(roleAgents, run.agent) ||
    !roleAgents.every((agent) => run.offeredAgents.includes(agent))
  ) {
    return { status: 'failed', failure: 'Invalid role agents' };
  }
  return {
    status: 'ok',
    plan: { task: read.task, adapter, choice: chosen.choice, roleAgents },
  };
}
