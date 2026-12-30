import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { account, cliConnection } from './auth-schema.ts';
import { project } from './project-schema.ts';

export const runnerToken = pgTable(
  'runner_token',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    name: text().notNull(),
    hash: text().notNull().unique(),
    createdBy: bigint('created_by', { mode: 'number' })
      .notNull()
      .references(() => account.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    allProjects: boolean('all_projects').notNull().default(true),
  },
  (table) => [
    check(
      'runner_token_name_check',
      sql`char_length(${table.name}) between 1 and 60`,
    ),
    uniqueIndex('runner_token_name_unique').on(sql`lower(${table.name})`),
    index().on(table.createdBy),
  ],
);

export const runnerTokenProject = pgTable(
  'runner_token_project',
  {
    tokenId: bigint('token_id', { mode: 'number' })
      .notNull()
      .references(() => runnerToken.id, { onDelete: 'cascade' }),
    projectId: bigint('project_id', { mode: 'number' })
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.tokenId, table.projectId] }),
    index().on(table.projectId),
  ],
);

export const runner = pgTable(
  'runner',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    connectionId: bigint('connection_id', { mode: 'number' })
      .unique()
      .references(() => cliConnection.id, { onDelete: 'cascade' }),
    tokenId: bigint('token_id', { mode: 'number' }).references(
      () => runnerToken.id,
      { onDelete: 'cascade' },
    ),
    name: text().notNull(),
    instance: text().notNull(),
    version: text().notNull(),
    agents: text().array().notNull(),
    labels: text().array().notNull(),
    trackers: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    slots: integer().notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
    ownProjects: text('own_projects'),
  },
  (table) => [
    check(
      'runner_own_projects_check',
      sql`${table.ownProjects} in ('all', 'selection')`,
    ),
    check('runner_slots_check', sql`${table.slots} between 1 and 16`),
    check(
      'runner_owner_check',
      sql`(${table.connectionId} is null) <> (${table.tokenId} is null)`,
    ),
    uniqueIndex('runner_token_name_unique_per_token')
      .on(table.tokenId, sql`lower(${table.name})`)
      .where(sql`${table.tokenId} is not null`),
  ],
);

export const runnerProject = pgTable(
  'runner_project',
  {
    runnerId: bigint('runner_id', { mode: 'number' })
      .notNull()
      .references(() => runner.id, { onDelete: 'cascade' }),
    projectId: bigint('project_id', { mode: 'number' })
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.runnerId, table.projectId] }),
    index().on(table.projectId),
  ],
);

export const job = pgTable(
  'job',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    projectId: bigint('project_id', { mode: 'number' })
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    issueRef: text('issue_ref').notNull(),
    agent: text().notNull(),
    state: text().notNull(),
    createdBy: bigint('created_by', { mode: 'number' }).references(
      () => account.id,
      { onDelete: 'set null' },
    ),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    queuedAt: timestamp('queued_at', { withTimezone: true }).notNull(),
    cancelRequestedAt: timestamp('cancel_requested_at', {
      withTimezone: true,
    }),
    cancelRequestedBy: bigint('cancel_requested_by', {
      mode: 'number',
    }).references(() => account.id, { onDelete: 'set null' }),
    cancelReason: text('cancel_reason'),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    result: text(),
    failure: text(),
    kind: text().notNull().default('build'),
    commentUrl: text('comment_url'),
    pullRequest: integer('pull_request'),
    runsOn: text('runs_on')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    auto: boolean().notNull().default(false),
    model: text(),
    effort: text(),
    roleAgents: text('role_agents').array().notNull().default([]),
  },
  (table) => [
    check(
      'job_issue_ref_check',
      sql`case when ${table.issueRef} ~ '^[1-9][0-9]{0,9}$' then ${table.issueRef}::bigint <= 2147483647 else ${table.issueRef} ~ '^[A-Z][A-Z0-9]{0,9}-[1-9][0-9]{0,8}$' end`,
    ),
    check(
      'job_kind_check',
      sql`${table.kind} in ('build', 'fix', 'answer', 'changes')`,
    ),
    check(
      'job_comment_url_check',
      sql`char_length(${table.commentUrl}) <= 500`,
    ),
    check(
      'job_comment_url_kind_check',
      sql`(${table.commentUrl} is not null) = (${table.kind} in ('answer', 'changes'))`,
    ),
    check('job_pull_request_check', sql`${table.pullRequest} > 0`),
    check(
      'job_pull_request_kind_check',
      sql`(${table.pullRequest} is not null) = (${table.kind} = 'changes')`,
    ),
    check(
      'job_runs_on_check',
      sql`coalesce(array_length(${table.runsOn}, 1), 0) <= 20`,
    ),
    check(
      'job_state_check',
      sql`${table.state} in ('queued', 'running', 'succeeded', 'failed', 'cancelled')`,
    ),
    check(
      'job_cancel_reason_check',
      sql`char_length(${table.cancelReason}) <= 500`,
    ),
    check('job_result_check', sql`char_length(${table.result}) <= 4000`),
    check('job_failure_check', sql`char_length(${table.failure}) <= 500`),
    uniqueIndex('job_open_issue_unique')
      .on(table.projectId, table.issueRef)
      .where(sql`${table.state} in ('queued', 'running')`),
    index().on(table.state, table.queuedAt),
    index().on(table.createdBy),
    index().on(table.cancelRequestedBy),
  ],
);

export const jobRun = pgTable(
  'job_run',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    jobId: bigint('job_id', { mode: 'number' })
      .notNull()
      .references(() => job.id, { onDelete: 'cascade' }),
    attempt: integer().notNull(),
    runnerId: bigint('runner_id', { mode: 'number' }).references(
      () => runner.id,
      { onDelete: 'set null' },
    ),
    runnerName: text('runner_name').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    leaseExpiresAt: timestamp('lease_expires_at', {
      withTimezone: true,
    }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    outcome: text(),
    exitCode: integer('exit_code'),
    recordedBytes: integer('recorded_bytes').notNull().default(0),
    recordingStopped: boolean('recording_stopped').notNull().default(false),
    queuedAt: timestamp('queued_at', { withTimezone: true }),
    sessionId: text('session_id'),
    failure: text(),
    pausedUntil: timestamp('paused_until', { withTimezone: true }),
  },
  (table) => [
    unique('job_run_job_attempt_unique').on(table.jobId, table.attempt),
    check('job_run_attempt_check', sql`${table.attempt} >= 1`),
    check(
      'job_run_outcome_check',
      sql`${table.outcome} in ('succeeded', 'failed', 'cancelled', 'idle', 'lost')`,
    ),
    check(
      'job_run_ended_check',
      sql`(${table.endedAt} is null) = (${table.outcome} is null)`,
    ),
    check(
      'job_run_session_id_check',
      sql`char_length(${table.sessionId}) between 1 and 200`,
    ),
    check('job_run_failure_check', sql`char_length(${table.failure}) <= 500`),
    check(
      'job_run_paused_check',
      sql`${table.endedAt} is null or ${table.pausedUntil} is null`,
    ),
    index().on(table.runnerId),
  ],
);

export const jobEvent = pgTable(
  'job_event',
  {
    runId: bigint('run_id', { mode: 'number' })
      .notNull()
      .references(() => jobRun.id, { onDelete: 'cascade' }),
    sequence: integer().notNull(),
    time: timestamp({ withTimezone: true }).notNull(),
    kind: text().notNull(),
    message: text().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.runId, table.sequence] }),
    check('job_event_sequence_check', sql`${table.sequence} >= 1`),
    check(
      'job_event_kind_check',
      sql`${table.kind} in ('text', 'action', 'failure', 'notice', 'summary')`,
    ),
    check(
      'job_event_message_check',
      sql`char_length(${table.message}) <= 4000`,
    ),
  ],
);
