import type { IssueStage, WorkItemIssue } from '../git-host/types.ts';
import { parseReference } from '../issues/reference.ts';
import type { ProjectOption } from '../projects/label.ts';
import type { Unreachable } from '../server/api-context.ts';
import type { TrendUnit } from '../stats/types.ts';

export const FRICTION_KINDS = ['tool-error', 'stop-blocked'] as const;

export type FrictionKind = (typeof FRICTION_KINDS)[number];

export const FRICTION_CATEGORIES = [
  'permission-denied',
  'hook-blocked',
  'tool-misuse',
  'command-failed',
  'other',
] as const;

export type FrictionCategory = (typeof FRICTION_CATEGORIES)[number];

export const KIND_LABELS: Record<FrictionKind, string> = {
  'tool-error': 'Tool errors',
  'stop-blocked': 'Stop blocked',
};

export const CATEGORY_LABELS: Record<FrictionCategory, string> = {
  'permission-denied': 'Permission denied',
  'hook-blocked': 'Blocked by a hook',
  'tool-misuse': 'Tool misuse',
  'command-failed': 'Command failed',
  other: 'Other',
};

export const REPEATED_FAILURES = 3;

export function parseKind(value: unknown): FrictionKind | undefined {
  return FRICTION_KINDS.find((kind) => kind === value);
}

export function parseRole(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

export function categoryOf(value: unknown): FrictionCategory {
  return FRICTION_CATEGORIES.find((category) => category === value) ?? 'other';
}

export type KindCounts = Record<FrictionKind, number>;

export interface FrictionBucket {
  start: string;
  frictions: number;
  apiCalls: number;
}

export interface CategoryRow {
  category: FrictionCategory;
  errors: number;
}

export interface ToolRow {
  tool: string;
  errors: number;
  mainCategory: FrictionCategory;
  threads: number;
}

export interface CommandRow {
  program: string | null;
  failures: number;
  exitCodes: number[];
  distinctCommands: number;
}

export interface RepeatedRow {
  program: string | null;
  failures: number;
  role: string;
  project: string;
  workItem: number | null;
  workItemReference: string | null;
  sessionId: string;
  subAgentId: string;
  commandHash: string;
  sessionTitle: string;
  lastAt: string;
}

export interface HookRow {
  command: string;
  blocks: number;
  sessions: number;
  lastAt: string;
}

export type FrictionFilter =
  | { session: string; issue?: undefined }
  | { session?: undefined; issue: string };

export function frictionFilterOf({
  session,
  issue,
  project,
}: {
  session: string | null | undefined;
  issue: string | null | undefined;
  project: string | null | undefined;
}): FrictionFilter | undefined {
  if (session !== null && session !== undefined && session !== '') {
    return { session };
  }
  const reference =
    issue === null || issue === undefined ? null : parseReference(issue);
  if (
    reference === null ||
    project === null ||
    project === undefined ||
    project === ''
  ) {
    return undefined;
  }
  return { issue: reference };
}

export type FrictionSubject =
  | { kind: 'session'; id: string; title: string | null; agent: string }
  | {
      kind: 'issue';
      project: string;
      number: number | null;
      reference: string;
      issue: WorkItemIssue;
    };

export interface RoleFrictionRow {
  role: string;
  threads: number;
  frictions: number;
  perThread: number;
  mainKind: FrictionKind | null;
}

export interface IssueFrictionRow {
  project: string;
  projectName: string;
  number: number | null;
  reference: string;
  issue: WorkItemIssue;
  stage: IssueStage | null;
  frictions: number;
  repeated: number;
}

export interface ThreadPeak {
  sessionId: string;
  sessionTitle: string;
  sessionAgent: string;
  description: string | null;
  peak: number;
}

export interface ContextPeaks {
  threads: ThreadPeak[];
  compacted: number;
  medianPeak: number | null;
  previous?: { medianPeak: number | null; threads: number };
}

export interface RoleOption {
  role: string;
  frictions: number;
}

export interface FrictionStats {
  kind: FrictionKind | null;
  role: string | null;
  frictions: number;
  apiCalls: number;
  counts: KindCounts;
  roleOptions: RoleOption[];
  unit: TrendUnit;
  buckets: FrictionBucket[];
  categories: CategoryRow[];
  tools: ToolRow[];
  commands: CommandRow[];
  repeated: RepeatedRow[];
  hooks: HookRow[];
  subject: FrictionSubject | null;
  roles: RoleFrictionRow[];
  issues: IssueFrictionRow[];
  context: ContextPeaks;
  projects: ProjectOption[];
  lastReportAt: string | null;
}

export type FrictionsResponse =
  | {
      status: 'ok';
      refreshSeconds: number;
      frictions: FrictionStats;
    }
  | Unreachable;
