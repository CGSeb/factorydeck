import type { FieldError } from '../auth/types.ts';
import type { MilestoneState } from '../git-host/types.ts';
import type { WaitingFor } from '../runners/job-types.ts';
import type { DefaultTokenHost } from './default-git-host-token.ts';
import type { TokenSource } from './effective-token.ts';
import type { GitHostKind } from './host-cli.ts';

export interface TeamProject {
  id: number;
  name: string;
  slug: string;
  remote: string;
  createdAt: string;
}

export interface AutomationSettings {
  autoBuild: boolean;
  autoFix: boolean;
  milestone: string | null;
  maxRunning: number | null;
  runnerLabels: string[];
  priorityLabels: string[];
  model: string | null;
  effort: Effort | null;
}

export type AutomationField = keyof AutomationSettings;

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;

export type Effort = (typeof EFFORTS)[number];

export interface ProjectAutomation extends AutomationSettings {
  agent: string;
  parallelWorkers: number | null;
  waitingFor: WaitingFor | null;
}

export interface ProjectMilestone {
  title: string;
  state: MilestoneState;
  dueOn: string | null;
}

export interface ListedProject extends TeamProject {
  sessions: number;
  gitHost: GitHostKind | null;
  tokenSet: boolean;
  tokenSetAt: string | null;
  tokenSetBy: { name: string } | null;
  automation: ProjectAutomation;
  milestones: ProjectMilestone[];
}

export interface PendingRemote {
  remote: string;
  sessions: number;
  firstAt: string | null;
  lastAt: string | null;
}

export interface NoRemote {
  sessions: number;
  folders: number;
}

export interface RemotesNotAdded {
  pendingRemotes: PendingRemote[];
  noRemote: NoRemote | null;
}

export type ProjectsResponse =
  | ({
      status: 'ok';
      refreshSeconds: number;
      secretKey: boolean;
      projects: ListedProject[];
    } & RemotesNotAdded)
  | { status: 'unreachable'; refreshSeconds: number };

export interface SourcedProject extends ListedProject {
  tokenSource: TokenSource | null;
}

export type DefaultTokensSet = Record<DefaultTokenHost, boolean>;

export type AdminProjectsResponse =
  | (Extract<ProjectsResponse, { status: 'ok' }> & {
      projects: SourcedProject[];
      defaultTokens: DefaultTokensSet;
      githubApp: boolean;
    })
  | Extract<ProjectsResponse, { status: 'unreachable' }>;

export interface NewProject {
  name: string;
  remote: string;
  slug: string;
}

export type ProjectFields =
  { ok: true; value: NewProject } | ({ ok: false } & FieldError);

export type AddProjectResult =
  | { status: 'added'; project: TeamProject }
  | { status: 'exists'; name: string };

export interface ProjectChanges {
  name?: string;
  remote?: string;
}

export type ProjectChangeFields =
  { ok: true; value: ProjectChanges } | ({ ok: false } & FieldError);

export type UpdateProjectResult =
  | { status: 'updated'; project: ListedProject }
  | { status: 'missing' }
  | { status: 'exists'; name: string };
export type RemoveProjectResult = 'removed' | 'not-found' | 'busy';

export type AutomationFields =
  | { ok: true; value: AutomationSettings }
  | { ok: false; error: string; field: AutomationField };

export const BUSY = 'Busy, try again';
export const BOOLEAN_ERROR = 'Must be true or false';
export const MILESTONE_ERROR = 'Milestone must be text of 1 to 200 characters';
export const MAX_RUNNING_ERROR =
  'Jobs at once must be a whole number from 1 to 32';
export const PRIORITY_LABELS_ERROR =
  'Priority labels must be at most 10 labels of 1 to 50 characters';
export const MODEL_ERROR = 'Use a model name, like claude-opus-5-5.';
export const EFFORT_ERROR =
  'Effort must be low, medium, high, xhigh, max or null';

export const NOT_A_REMOTE = 'Not a git remote';
export const NAME_TYPE_ERROR = 'Name must be text';
export const NAME_REQUIRED = 'Name is required';
export const NAME_LENGTH_ERROR = 'Name must be at most 80 characters';

export function remoteTaken(name: string): string {
  return `This remote is already the project ${name}`;
}
