import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  integer,
  jsonb,
  pgTable,
  pgView,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type { StageLabels } from '../git-host/outcome.ts';
import type {
  IssueAssignee,
  LabelChange,
  ReportText,
  SerenityReport,
  StateEvent,
} from '../git-host/types.ts';

const issueColumns = () => ({
  ref: text().notNull(),
  number: integer(),
  title: text().notNull(),
  state: text().notNull(),
  labels: jsonb().$type<{ name: string; color: string | null }[]>().notNull(),
  url: text().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  reopened: boolean().notNull().default(false),
  stateEvents: jsonb('state_events')
    .$type<StateEvent[]>()
    .notNull()
    .default([]),
  needsSpec: jsonb('needs_spec').$type<LabelChange[]>().notNull().default([]),
});

export const gitHostIssue = pgTable(
  'git_host_issue',
  {
    remote: text().notNull(),
    ...issueColumns(),
    milestone: integer(),
    assignees: jsonb().$type<IssueAssignee[]>().notNull().default([]),
    blockedBy: jsonb('blocked_by').$type<string[]>().notNull().default([]),
    ready: jsonb().$type<LabelChange[]>().notNull().default([]),
    working: jsonb().$type<LabelChange[]>().notNull().default([]),
    review: jsonb().$type<LabelChange[]>().notNull().default([]),
    blocked: jsonb().$type<LabelChange[]>().notNull().default([]),
    ignoredLabels: jsonb('ignored_labels')
      .$type<string[]>()
      .notNull()
      .default([]),
  },
  (table) => [
    primaryKey({ columns: [table.remote, table.ref] }),
    check(
      'git_host_issue_ref_check',
      sql`case when ${table.ref} ~ '^[1-9][0-9]{0,9}$' then ${table.ref}::bigint <= 2147483647 else ${table.ref} ~ '^[A-Z][A-Z0-9]{0,9}-[1-9][0-9]{0,8}$' end and ${table.number} is not distinct from (case when ${table.ref} ~ '^[0-9]+$' then ${table.ref}::integer end)`,
    ),
  ],
);

export const gitHostMilestone = pgTable(
  'git_host_milestone',
  {
    remote: text().notNull(),
    id: integer().notNull(),
    title: text().notNull(),
    state: text().notNull(),
    dueOn: date('due_on', { mode: 'string' }),
  },
  (table) => [primaryKey({ columns: [table.remote, table.id] })],
);

const requestColumns = () => ({
  number: integer().notNull(),
  title: text().notNull(),
  state: text().notNull(),
  draft: boolean().notNull(),
  headBranch: text('head_branch').notNull(),
  url: text().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  mergedAt: timestamp('merged_at', { withTimezone: true }),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  closes: jsonb().$type<string[]>().notNull(),
  checks: text().notNull(),
  report: jsonb().$type<SerenityReport>(),
  reports: jsonb().$type<SerenityReport[]>().notNull().default([]),
});

export const gitHostRequest = pgTable(
  'git_host_request',
  {
    remote: text().notNull(),
    ...requestColumns(),
    reportTexts: jsonb('report_texts')
      .$type<ReportText[]>()
      .notNull()
      .default([]),
  },
  (table) => [primaryKey({ columns: [table.remote, table.number] })],
);

const gitHostSettingColumns = () => ({
  gitHost: text('git_host'),
  repository: text(),
  syncedFrom: timestamp('synced_from', { withTimezone: true }),
  error: text(),
  errorGitHost: text('error_git_host'),
  stageLabels: jsonb('stage_labels').$type<StageLabels>(),
  autoMerge: boolean('auto_merge'),
  bugLabel: text('bug_label'),
  historyRead: boolean('history_read').notNull().default(false),
  fixRead: boolean('fix_read').notNull().default(false),
  stateEventsRead: boolean('state_events_read').notNull().default(false),
  bodyClosesRead: boolean('body_closes_read').notNull().default(false),
});

export const gitHostProject = pgTable(
  'git_host_project',
  {
    remote: text().primaryKey(),
    ...gitHostSettingColumns(),
    milestonesRead: boolean('milestones_read').notNull().default(false),
    assigneesRead: boolean('assignees_read').notNull().default(false),
    blockersRead: boolean('blockers_read').notNull().default(false),
    agent: text(),
    roleAgents: text('role_agents').array().notNull().default([]),
    parallelWorkers: integer('parallel_workers'),
    mergeMethod: text('merge_method'),
    readyRead: boolean('ready_read').notNull().default(false),
    reportTextsRead: boolean('report_texts_read').notNull().default(false),
    flowHistoryRead: boolean('flow_history_read').notNull().default(false),
    trackerKind: text('tracker_kind'),
    trackerTeam: text('tracker_team'),
    trackerProject: text('tracker_project'),
    trackerLabel: text('tracker_label'),
    trackerDone: text('tracker_done'),
    trackerUnclosed: text('tracker_unclosed').array().notNull().default([]),
    errorTracker: text('error_tracker'),
  },
  (table) => [
    check(
      'git_host_project_parallel_workers_check',
      sql`${table.parallelWorkers} between 1 and 32`,
    ),
    check(
      'git_host_project_merge_method_check',
      sql`${table.mergeMethod} in ('squash', 'merge', 'rebase')`,
    ),
  ],
);

export const gitHostRun = pgTable('git_host_run', {
  id: text().primaryKey(),
  finishedAt: timestamp('finished_at', { withTimezone: true }).notNull(),
});

export const projectGitHost = pgView('project_git_host', {
  project: text().notNull(),
  remote: text().notNull(),
  ...gitHostSettingColumns(),
}).as(
  sql`select p.slug as project, g.remote, g.git_host, g.repository, g.synced_from, g.error, g.error_git_host, g.stage_labels, g.auto_merge, g.bug_label, g.history_read, g.fix_read, g.state_events_read, g.body_closes_read from git_host_project g join project p on p.remote = g.remote`,
);

export const projectIssue = pgView('project_issue', {
  project: text().notNull(),
  ...issueColumns(),
}).as(
  sql`select p.slug as project, i.ref, i.number, i.title, i.state, i.labels, i.url, i.created_at, i.closed_at, i.updated_at, i.reopened, i.state_events, i.needs_spec from git_host_issue i join project p on p.remote = i.remote`,
);

export const projectRequest = pgView('project_request', {
  project: text().notNull(),
  ...requestColumns(),
}).as(
  sql`select p.slug as project, q.number, q.title, q.state, q.draft, q.head_branch, q.url, q.created_at, q.merged_at, q.closed_at, q.updated_at, q.closes, q.checks, q.report, q.reports from git_host_request q join project p on p.remote = q.remote`,
);
