import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  integer,
  pgView,
  bigserial,
  pgTable,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import { account } from './auth-schema.ts';
import { trackerConnection } from './tracker-schema.ts';

export const project = pgTable(
  'project',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    name: text().notNull(),
    slug: text().notNull().unique(),
    remote: text().notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: bigint('created_by', { mode: 'number' }).references(
      () => account.id,
      { onDelete: 'set null' },
    ),
    gitHost: text('git_host'),
    tokenCiphertext: text('token_ciphertext'),
    tokenSetAt: timestamp('token_set_at', { withTimezone: true }),
    tokenSetBy: bigint('token_set_by', { mode: 'number' }).references(
      () => account.id,
      { onDelete: 'set null' },
    ),
    tokenRemovals: integer('token_removals').notNull().default(0),
    autoBuild: boolean('auto_build').notNull().default(false),
    autoFix: boolean('auto_fix').notNull().default(false),
    autoMilestone: text('auto_milestone'),
    maxRunning: integer('max_running'),
    runnerLabels: text('runner_labels')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    priorityLabels: text('priority_labels')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    model: text(),
    effort: text(),
    trackerConnectionId: bigint('tracker_connection_id', {
      mode: 'number',
    }).references(() => trackerConnection.id, { onDelete: 'restrict' }),
    trackerTeam: text('tracker_team'),
    trackerProjectId: text('tracker_project_id'),
    trackerProjectName: text('tracker_project_name'),
    trackerLabel: text('tracker_label'),
    trackerTokenCiphertext: text('tracker_token_ciphertext'),
    trackerTokenSetAt: timestamp('tracker_token_set_at', {
      withTimezone: true,
    }),
    trackerTokenSetBy: bigint('tracker_token_set_by', {
      mode: 'number',
    }).references(() => account.id, { onDelete: 'set null' }),
    trackerChanges: integer('tracker_changes').notNull().default(0),
    notifySince: timestamp('notify_since', { withTimezone: true }),
  },
  (table) => [
    check(
      'project_tracker_check',
      sql`${table.trackerConnectionId} is not null or (${table.trackerTeam} is null and ${table.trackerProjectId} is null and ${table.trackerProjectName} is null and ${table.trackerLabel} is null and ${table.trackerTokenCiphertext} is null and ${table.trackerTokenSetAt} is null and ${table.trackerTokenSetBy} is null)`,
    ),
    check(
      'project_tracker_project_check',
      sql`(${table.trackerProjectId} is null) = (${table.trackerProjectName} is null)`,
    ),
    check(
      'project_tracker_label_check',
      sql`char_length(${table.trackerLabel}) between 1 and 80`,
    ),
    check(
      'project_tracker_token_check',
      sql`(${table.trackerTokenCiphertext} is null) = (${table.trackerTokenSetAt} is null) and (${table.trackerTokenCiphertext} is not null or ${table.trackerTokenSetBy} is null)`,
    ),
    check(
      'project_auto_milestone_check',
      sql`char_length(${table.autoMilestone}) between 1 and 200`,
    ),
    check(
      'project_max_running_check',
      sql`${table.maxRunning} between 1 and 32`,
    ),
    check(
      'project_runner_labels_check',
      sql`coalesce(array_length(${table.runnerLabels}, 1), 0) <= 20`,
    ),
    check(
      'project_priority_labels_check',
      sql`coalesce(array_length(${table.priorityLabels}, 1), 0) <= 10`,
    ),
    check(
      'project_git_host',
      sql`${table.gitHost} is null or ${table.gitHost} in ('github', 'gitlab')`,
    ),
  ],
);

export const defaultGitHostToken = pgTable(
  'default_git_host_token',
  {
    host: text().primaryKey(),
    tokenCiphertext: text('token_ciphertext'),
    setAt: timestamp('set_at', { withTimezone: true }),
    setBy: bigint('set_by', { mode: 'number' }).references(() => account.id, {
      onDelete: 'set null',
    }),
    removals: integer().notNull().default(0),
  },
  (table) => [
    check(
      'default_git_host_token_host',
      sql`${table.host} in ('github.com', 'gitlab.com')`,
    ),
  ],
);

export const projectRule = pgTable(
  'project_rule',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    projectId: bigint('project_id', { mode: 'number' })
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    position: integer().notNull(),
    name: text(),
    description: text(),
    agentType: text('agent_type'),
    source: text(),
    pattern: text(),
  },
  (table) => [
    unique().on(table.projectId, table.kind, table.position),
    check('project_rule_kind', sql`${table.kind} in ('role', 'work_item')`),
    check('project_rule_position', sql`${table.position} >= 0`),
    check(
      'project_rule_role',
      sql`${table.kind} <> 'role' or ${table.name} is not null`,
    ),
    check(
      'project_rule_work_item',
      sql`${table.kind} <> 'work_item' or (${table.source} is not null and ${table.pattern} is not null)`,
    ),
  ],
);
export const removedSession = pgTable('removed_session', {
  sessionId: text('session_id').primaryKey(),
  projectName: text('project_name').notNull(),
  removedAt: timestamp('removed_at', { withTimezone: true }).notNull(),
});

export const rootRemote = pgTable('root_remote', {
  root: text().primaryKey(),
  remote: text().notNull(),
});

const ROOT_PROJECT = sql.raw(
  'root_remote r join project p on p.remote = r.remote',
);

export const projectRoot = pgView('project_root', {
  root: text().notNull(),
  project: text().notNull(),
}).as(sql`select r.root, p.slug as project from ${ROOT_PROJECT}`);

export const projectSession = pgView('project_session', {
  id: text().notNull(),
  agent: text().notNull(),
  project: text().notNull(),
  root: text().notNull(),
  cwd: text(),
  cwdFromMain: boolean('cwd_from_main').notNull(),
  gitBranch: text('git_branch').notNull(),
  gitBranches: text('git_branches').array().notNull(),
  title: text().notNull(),
  firstAt: timestamp('first_at', { withTimezone: true }),
  lastAt: timestamp('last_at', { withTimezone: true }),
  turnEnded: boolean('turn_ended').notNull(),
}).as(
  sql`select s.id, s.agent, p.slug as project, s.project as root, s.cwd, s.cwd_from_main, s.git_branch, s.git_branches, s.title, s.first_at, s.last_at, s.turn_ended from session s left join root_remote r on r.root = s.project join project p on p.remote = coalesce(r.remote, s.remote)`,
);
