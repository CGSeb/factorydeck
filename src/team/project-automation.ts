import { compareText } from '../text/compare.ts';
import { eq, inArray } from 'drizzle-orm';
import {
  gitHostMilestone,
  gitHostProject,
  project,
  trackerConnection,
} from '../db/schema.ts';
import { compareMilestones } from '../git-host/issue-milestones.ts';
import type { Transaction } from '../db/transaction.ts';
import { DEFAULT_AGENT } from '../runners/agent-name.ts';
import { LABELS_ERROR, MAX_LABELS, labelName } from '../runners/heartbeat.ts';
import type { Reader } from '../runners/job-read.ts';
import { onlineRunners } from '../runners/online-runners.ts';
import { type OnlineRunner, waitingFor } from '../runners/waiting-for.ts';
import {
  type TrackerKind,
  trackerKindOf,
} from '../trackers/connection-types.ts';
import {
  type AutomationField,
  type AutomationFields,
  type AutomationSettings,
  type ProjectAutomation,
  type ProjectMilestone,
  BOOLEAN_ERROR,
  EFFORT_ERROR,
  MAX_RUNNING_ERROR,
  MILESTONE_ERROR,
  MODEL_ERROR,
  PRIORITY_LABELS_ERROR,
} from './project-types.ts';
import {
  effortOf,
  modelOf,
  storedEffort,
  storedModel,
} from './project-model.ts';
import {
  MAX_PRIORITY_LABELS,
  MAX_PRIORITY_LABEL_LENGTH,
  priorityLabels,
} from './priority-labels.ts';

const MAX_MILESTONE_LENGTH = 200;
const MAX_RUNNING = 32;

function refused(field: AutomationField, error: string): AutomationFields {
  return { ok: false, error, field };
}

function milestoneOf(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  const title = value.trim();
  return title.length >= 1 && title.length <= MAX_MILESTONE_LENGTH
    ? title
    : undefined;
}

function isMaxRunning(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= 1 &&
      value <= MAX_RUNNING)
  );
}

function labelsOf(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length > MAX_LABELS) return undefined;
  const labels = new Set<string>();
  for (const item of value as unknown[]) {
    const label = labelName(item);
    if (label === undefined) return undefined;
    labels.add(label);
  }
  return [...labels].toSorted(compareText);
}

function priorityLabelsOf(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const entries = value as unknown[];
  if (!entries.every((entry) => typeof entry === 'string')) return undefined;
  const labels = priorityLabels(entries);
  return labels.length <= MAX_PRIORITY_LABELS &&
    labels.every((label) => label.length <= MAX_PRIORITY_LABEL_LENGTH)
    ? labels
    : undefined;
}

export function automationFields(
  body: Record<string, unknown>,
): AutomationFields {
  const { autoBuild, autoFix, maxRunning } = body;
  if (typeof autoBuild !== 'boolean')
    return refused('autoBuild', BOOLEAN_ERROR);
  if (typeof autoFix !== 'boolean') return refused('autoFix', BOOLEAN_ERROR);
  const milestone = milestoneOf(body['milestone']);
  if (milestone === undefined) return refused('milestone', MILESTONE_ERROR);
  if (!isMaxRunning(maxRunning)) {
    return refused('maxRunning', MAX_RUNNING_ERROR);
  }
  const runnerLabels = labelsOf(body['runnerLabels']);
  if (runnerLabels === undefined) return refused('runnerLabels', LABELS_ERROR);
  const priority = priorityLabelsOf(body['priorityLabels']);
  if (priority === undefined) {
    return refused('priorityLabels', PRIORITY_LABELS_ERROR);
  }
  const model = modelOf(body['model']);
  if (model === undefined) return refused('model', MODEL_ERROR);
  const effort = effortOf(body['effort']);
  if (effort === undefined) return refused('effort', EFFORT_ERROR);
  return {
    ok: true,
    value: {
      autoBuild,
      autoFix,
      milestone,
      maxRunning,
      runnerLabels,
      priorityLabels: priority,
      model,
      effort,
    },
  };
}

export interface AutomationRow {
  id: number;
  remote: string;
  trackerConnectionId: number | null;
  autoBuild: boolean;
  autoFix: boolean;
  autoMilestone: string | null;
  maxRunning: number | null;
  runnerLabels: string[];
  priorityLabels: string[];
  model: string | null;
  effort: string | null;
}

export interface RemoteSettings {
  agent: string | null;
  roleAgents: string[];
  parallelWorkers: number | null;
}

export interface AutomationContext {
  remotes: Map<string, RemoteSettings>;
  milestones: Map<string, ProjectMilestone[]>;
  online: OnlineRunner[];
  trackers: Map<number, TrackerKind>;
}

function milestoneState(value: string): ProjectMilestone['state'] {
  return value === 'closed' ? 'closed' : 'open';
}

export async function automationContext(
  db: Reader,
  remotes: readonly string[],
  at: Date,
): Promise<AutomationContext> {
  if (remotes.length === 0) {
    return {
      remotes: new Map(),
      milestones: new Map(),
      online: [],
      trackers: new Map(),
    };
  }
  const settings = await db
    .select({
      remote: gitHostProject.remote,
      agent: gitHostProject.agent,
      roleAgents: gitHostProject.roleAgents,
      parallelWorkers: gitHostProject.parallelWorkers,
    })
    .from(gitHostProject)
    .where(inArray(gitHostProject.remote, [...remotes]));
  const milestoneRows = await db
    .select({
      remote: gitHostMilestone.remote,
      title: gitHostMilestone.title,
      state: gitHostMilestone.state,
      dueOn: gitHostMilestone.dueOn,
    })
    .from(gitHostMilestone)
    .where(inArray(gitHostMilestone.remote, [...remotes]));
  const online = await onlineRunners(db, at);
  const connections = await db
    .select({ id: trackerConnection.id, kind: trackerConnection.kind })
    .from(trackerConnection);
  const milestones = new Map<string, ProjectMilestone[]>();
  for (const { remote, title, state, dueOn } of milestoneRows) {
    milestones.set(remote, [
      ...(milestones.get(remote) ?? []),
      { title, state: milestoneState(state), dueOn },
    ]);
  }
  for (const list of milestones.values()) list.sort(compareMilestones);
  return {
    remotes: new Map(settings.map(({ remote, ...rest }) => [remote, rest])),
    milestones,
    online,
    trackers: new Map(
      connections.map(({ id, kind }) => [id, trackerKindOf(kind)]),
    ),
  };
}

function trackerOf(
  row: AutomationRow,
  context: AutomationContext,
): TrackerKind | null {
  const { trackerConnectionId } = row;
  if (trackerConnectionId === null) return null;
  return context.trackers.get(trackerConnectionId) ?? null;
}

export function automationOf(
  row: AutomationRow,
  context: AutomationContext,
): ProjectAutomation {
  const settings = context.remotes.get(row.remote);
  const agent = settings?.agent ?? DEFAULT_AGENT;
  return {
    autoBuild: row.autoBuild,
    autoFix: row.autoFix,
    milestone: row.autoMilestone,
    maxRunning: row.maxRunning,
    runnerLabels: row.runnerLabels,
    priorityLabels: row.priorityLabels,
    model: row.model,
    effort: storedEffort(row.effort),
    agent,
    parallelWorkers: settings?.parallelWorkers ?? null,
    waitingFor: waitingFor(
      {
        agent,
        roleAgents: settings?.roleAgents ?? [],
        runsOn: row.runnerLabels,
        projectId: row.id,
        tracker: trackerOf(row, context),
      },
      context.online,
    ),
  };
}

export function milestonesOf(
  remote: string,
  context: AutomationContext,
): ProjectMilestone[] {
  return context.milestones.get(remote) ?? [];
}

export async function saveAutomation(
  tx: Transaction,
  id: number,
  settings: AutomationSettings,
  at: Date,
): Promise<ProjectAutomation | undefined> {
  const [found] = await tx
    .select({ agent: gitHostProject.agent })
    .from(project)
    .leftJoin(gitHostProject, eq(gitHostProject.remote, project.remote))
    .where(eq(project.id, id));
  if (found === undefined) return undefined;
  const [row] = await tx
    .update(project)
    .set({
      autoBuild: settings.autoBuild,
      autoFix: settings.autoFix,
      autoMilestone: settings.milestone,
      maxRunning: settings.maxRunning,
      runnerLabels: settings.runnerLabels,
      priorityLabels: settings.priorityLabels,
      model: storedModel(settings.model, found.agent ?? DEFAULT_AGENT),
      effort: settings.effort,
    })
    .where(eq(project.id, id))
    .returning();
  if (row === undefined) return undefined;
  return automationOf(row, await automationContext(tx, [row.remote], at));
}

export async function storedAutomation(
  db: Reader,
  id: number,
  at: Date,
): Promise<ProjectAutomation | undefined> {
  const [row] = await db.select().from(project).where(eq(project.id, id));
  if (row === undefined) return undefined;
  return automationOf(row, await automationContext(db, [row.remote], at));
}
