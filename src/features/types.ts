import type { BugFix, BugVersionSpan } from '../bugs/types.ts';
import type { IssueJob, IssueJobLine } from '../runners/job-types.ts';
import type { ProjectOption } from '../projects/label.ts';
import type {
  GitHostMilestone,
  IssueAssignee,
  IssueBlocker,
  IssueDetail,
  IssueOutcome,
  WorkItemIssue,
} from '../git-host/types.ts';
import type { MilestoneCount } from '../git-host/issue-milestones.ts';
import type { StagePeriod } from '../git-host/stage-periods.ts';
import type { IssueKind, ListKind } from '../git-host/kind.ts';
import type { Period, TokenCounts } from '../overview/types.ts';
import type { SessionState } from '../sessions/types.ts';

export const ORCHESTRATION_ROLE = 'Orchestration';

export const INVALID_VERSION = 'invalid-version';

export function issueNumber(value: string): number | undefined {
  if (!/^\d+$/.test(value)) return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : undefined;
}

export interface FeatureUsage {
  sessions: number;
  apiCalls: number;
  tokens: number;
  tokenCounts: TokenCounts;
  costUsd: number | null;
  orchestrationCostUsd: number | null;
}

export interface FeatureRoleShare {
  role: string;
  tokens: number;
  tokenCounts: TokenCounts;
  costUsd: number | null;
}

export interface FeatureAllTime {
  sessions: number;
  lastAt: string | null;
}

export type FeatureBlocker = IssueBlocker & {
  kind: IssueKind | null;
  job: IssueJob | null;
  waitingOn: string[];
};

export interface FeatureRow extends FeatureUsage {
  project: string;
  projectName: string;
  number: number | null;
  reference: string;
  issue: WorkItemIssue;
  kind: IssueKind | null;
  milestone: GitHostMilestone | null;
  assignees: IssueAssignee[];
  blockedBy: FeatureBlocker[];
  outcome: IssueOutcome | null;
  lastAt: string | null;
  roles: FeatureRoleShare[];
  allTime: FeatureAllTime;
  job: IssueJob | null;
  failedJobs: number;
}

export interface FeatureTotals {
  sessions: number;
  apiCalls: number;
  tokens: number;
  tokenCounts: TokenCounts;
  costUsd: number;
  unknownPriceCalls: number;
}

export interface MergedSummary {
  issues: number;
  costPerIssueUsd: number | null;
  tokensPerIssue: number | null;
  withoutPerson: number | null;
  unknownPriceCalls: number;
}

export type { IssueJob, IssueJobLine };

export type KindCounts = Record<IssueKind, number>;

export interface FeatureList {
  rows: FeatureRow[];
  noWorkItem: FeatureUsage | null;
  totals: FeatureTotals;
  merged: MergedSummary;
  projects: ProjectOption[];
  bugTickets: boolean;
  kinds: KindCounts;
  milestones: MilestoneCount[];
  listedTotals?: FeatureTotals;
}

export interface FeatureQuery {
  period: Period;
  timeZone: string;
  project?: string | undefined;
  kind?: ListKind | undefined;
  milestone?: string | undefined;
  now?: Date;
}

export interface FeatureRole {
  role: string;
  threads: number;
  apiCalls: number;
  tokens: number;
  tokenCounts: TokenCounts;
  costUsd: number | null;
}

export interface FeatureSession {
  id: string;
  title: string;
  state: SessionState;
  lastAt: string | null;
  tokens: number;
  tokenCounts: TokenCounts;
  costUsd: number | null;
}

export interface FeatureThread {
  sessionId: string;
  sessionTitle: string;
  sessionAgent: string;
  threadId: string;
  role: string;
  description: string | null;
  firstAt: string | null;
  lastAt: string | null;
  tokens: number;
  tokenCounts: TokenCounts;
  costUsd: number | null;
}

export interface FeatureDetail {
  project: string;
  projectName: string;
  number: number | null;
  reference: string;
  issue: WorkItemIssue;
  kind: IssueKind | null;
  milestone: GitHostMilestone | null;
  assignees: IssueAssignee[];
  blockedBy: FeatureBlocker[];
  ignoredLabels: string[];
  fix: BugFix | null;
  version: BugVersionSpan | null;
  detail: IssueDetail | null;
  roles: FeatureRole[];
  orchestration: FeatureRole | null;
  sessions: FeatureSession[];
  threads: FeatureThread[];
  frictions: number;
  allTime: FeatureAllTime;
  job: IssueJob | null;
  jobs: IssueJobLine[];
  stagePeriods: StagePeriod[];
}

interface Refresh {
  refreshSeconds: number;
}

export type FeatureListResponse =
  | ({ status: 'ok'; list: FeatureList } & Refresh)
  | { status: 'unreachable'; refreshSeconds: number };

export type FeatureResponse =
  | ({ status: 'ok'; feature: FeatureDetail } & Refresh)
  | { status: 'not-found'; refreshSeconds: number }
  | { status: 'invalid-version'; error: string; refreshSeconds: number }
  | { status: 'unreachable'; refreshSeconds: number };
