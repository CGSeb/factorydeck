import { eq } from 'drizzle-orm';
import { afterEach, beforeEach } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostProject, project } from '../db/schema.ts';
import type { ProjectOutcomeSettings } from '../git-host/outcome-settings.ts';
import { type Success, saveSuccess } from '../git-host/store.ts';
import type {
  CollectedIssue,
  GitHostName,
  RequestRecord,
} from '../git-host/types.ts';
import type { Message } from '../notifications/types.ts';
import { NO_FACTORY_TRACKER } from '../trackers/factory-tracker.ts';
import { createTestDatabase } from './postgres.ts';
import { T0, addProject, deliveriesOf, later } from './webhooks.ts';

export const REMOTE = 'github.com/owner/shop';
export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const FIRST_RUN = later(HOUR);
export const SECOND_RUN = later(2 * HOUR);
export const THIRD_RUN = later(3 * HOUR);

export const SETTINGS: ProjectOutcomeSettings = {
  labels: {
    ready: 'agent:ready',
    working: 'agent:working',
    needs_spec: 'agent:needs-spec',
    review: 'agent:review',
    blocked: 'agent:blocked',
  },
  specLabel: 'spec',
  autoMerge: true,
  bugLabel: 'bug',
  agent: 'claude-code',
  roleAgents: [],
  parallelWorkers: null,
  mergeMethod: null,
  tracker: NO_FACTORY_TRACKER,
};

export function issue(
  number: number,
  extra: Partial<Extract<CollectedIssue, { number: number }>> = {},
): CollectedIssue {
  return {
    number,
    title: `Issue ${String(number)}`,
    state: 'closed',
    labels: [{ name: 'spec', color: null }],
    url: `https://github.com/owner/shop/issues/${String(number)}`,
    createdAt: T0.toISOString(),
    closedAt: null,
    updatedAt: T0.toISOString(),
    reopened: false,
    stateEvents: [],
    labelEvents: [],
    milestone: null,
    assignees: [],
    ...extra,
  };
}

export function ticket(ref: string): CollectedIssue {
  return {
    ...issue(1),
    ref,
    number: null,
    title: `Ticket ${ref}`,
    ignoredLabels: [],
  };
}

export function merged(
  number: number,
  mergedAt: Date | null,
  closes: string[],
  extra: Partial<RequestRecord> = {},
): RequestRecord {
  return {
    number,
    title: `Request ${String(number)}`,
    state: 'merged',
    draft: false,
    headBranch: `feat/${String(number)}`,
    url: `https://github.com/owner/shop/pull/${String(number)}`,
    createdAt: T0.toISOString(),
    mergedAt: mergedAt?.toISOString() ?? null,
    closedAt: mergedAt?.toISOString() ?? null,
    updatedAt: (mergedAt ?? T0).toISOString(),
    closes,
    checks: 'passing',
    report: null,
    reports: [],
    reportTexts: [],
    ...extra,
  };
}

export interface Save {
  startedAt: Date;
  now?: Date;
  replace?: boolean;
  issues?: CollectedIssue[];
  requests?: RequestRecord[];
  gitHost?: GitHostName;
  autoMerge?: boolean | null;
}

export interface MergedSaves {
  db: () => Database;
  projectId: () => number;
  save: (save: Save) => Promise<void>;
  firstRead: () => Promise<void>;
  notifySince: () => Promise<Date | null>;
  syncedFrom: () => Promise<Date | null>;
  messages: () => Promise<Message[]>;
  keys: () => Promise<string[]>;
}

export function mergedSaves(): MergedSaves {
  let db: Database | undefined;
  let close: () => Promise<void> = () => Promise.resolve();
  let projectId = 0;
  beforeEach(async () => {
    ({ db, close } = await createTestDatabase({ linkRoots: false }));
    projectId = await addProject(db);
  });
  afterEach(async () => {
    await close();
  });
  const database = (): Database => {
    if (db === undefined) throw new Error('No test database');
    return db;
  };
  const save = (saved: Save): Promise<void> =>
    saveSuccess(database(), REMOTE, successOf(saved));
  return {
    db: database,
    projectId: () => projectId,
    save,
    firstRead: () =>
      save({ startedAt: FIRST_RUN, replace: true, issues: [issue(12)] }),
    notifySince: () => notifySinceOf(database(), projectId),
    syncedFrom: () => syncedFromOf(database()),
    messages: async () =>
      (await deliveriesOf(database())).map((row) => row.message),
    keys: async () =>
      (await deliveriesOf(database())).map((row) => row.eventKey),
  };
}

function successOf({
  startedAt,
  now = later(MINUTE, startedAt),
  replace = false,
  issues = [],
  requests = [],
  gitHost = 'github',
  autoMerge = SETTINGS.autoMerge,
}: Save): Success {
  return {
    gitHost,
    repository: 'owner/shop',
    startedAt,
    replace,
    changes: { issues, requests },
    milestones: [],
    blockers: null,
    settings: { ...SETTINGS, autoMerge },
    now,
  };
}

async function notifySinceOf(
  db: Database,
  projectId: number,
): Promise<Date | null> {
  const [row] = await db
    .select({ at: project.notifySince })
    .from(project)
    .where(eq(project.id, projectId));
  return row?.at ?? null;
}

async function syncedFromOf(db: Database): Promise<Date | null> {
  const [row] = await db
    .select({ at: gitHostProject.syncedFrom })
    .from(gitHostProject)
    .where(eq(gitHostProject.remote, REMOTE));
  return row?.at ?? null;
}
