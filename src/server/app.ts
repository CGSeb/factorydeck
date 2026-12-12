import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { type Context, Hono, type Next } from 'hono';
import type { OverviewQuery } from '../overview/query.ts';
import type { JobStore } from '../runners/job-types.ts';
import {
  type OverviewData,
  type OverviewResponse,
  isPeriod,
} from '../overview/types.ts';
import type { AnswerSource } from '../features/answers.ts';
import type { PullRequestSource } from '../features/pull-requests.ts';
import { accountRoutes } from './account-routes.ts';
import { CALLBACK_PATH } from '../github-app/manifest.ts';
import { githubAppCallback } from './admin-github-app-routes.ts';
import { type AdminSource, adminRoutes } from './admin-routes.ts';
import { answerRoutes } from './answer-routes.ts';
import { pullRequestRoutes } from './pull-request-routes.ts';
import { type ApiContext, apiContext, isTimeZone } from './api-context.ts';
import { bodySizeGuard, jsonBodyGuard, sessionGuard } from './auth-guard.ts';
import { type AuthEnv, type AuthSource, authRoutes } from './auth-routes.ts';
import { bugRoutes } from './bug-routes.ts';
import { cliApprovalRoutes } from './cli-approval-routes.ts';
import { type CliSource, cliRoutes } from './cli-routes.ts';
import { type FeatureSource, featureRoutes } from './feature-routes.ts';
import { frictionRoutes } from './friction-routes.ts';
import { invitationAuthRoutes } from './invitation-routes.ts';
import { jobRoutes } from './job-routes.ts';
import { type GitHostSource, gitHostRoutes } from './git-host-routes.ts';
import type { DatabaseCheck } from './health.ts';
import { type ProjectSource, projectRoutes } from './project-routes.ts';
import { type ResetSource, resetRoutes } from './reset-routes.ts';
import { type RoleSource, roleRoutes } from './role-routes.ts';
import type { RunnerSource } from '../runners/list.ts';
import type { RunnerTokens } from '../runners/runner-tokens.ts';
import { runnerListRoutes } from './runner-list-routes.ts';
import { runnerTokenRoutes } from './runner-token-routes.ts';
import { type SessionSource, sessionRoutes } from './session-routes.ts';
import { type SidebarSource, sidebarRoutes } from './sidebar-routes.ts';
import { type SkillSource, skillRoutes } from './skill-routes.ts';
import { type StatsSource, statsRoutes } from './stats-routes.ts';
import { type TeamSource, teamRoutes } from './team-routes.ts';

export interface OverviewSource {
  load: (query: OverviewQuery) => Promise<OverviewData>;
  refreshSeconds: number;
}

export interface AppOptions {
  checkDatabase: DatabaseCheck;
  schemaReady?: (() => boolean) | undefined;
  /** Folder of the built UI; when it holds no `index.html`, the UI is reported as not built. */
  uiDir: string;
  publicUrl?: string | undefined;
  overview: OverviewSource;
  sessions: SessionSource;
  skills: SkillSource;
  roles: RoleSource;
  features: FeatureSource;
  projects: ProjectSource;
  gitHost: GitHostSource;
  stats: StatsSource;
  sidebar?: SidebarSource | undefined;
  auth: AuthSource;
  team?: TeamSource | undefined;
  resets?: ResetSource | undefined;
  admin?: AdminSource | undefined;
  cli?: CliSource | undefined;
  runners?: RunnerSource | undefined;
  cliLatestVersion?: (() => string | null) | undefined;
  runnerTokens?: RunnerTokens | undefined;
  jobs?: JobStore | undefined;
  answers?: AnswerSource | undefined;
  pullRequests?: PullRequestSource | undefined;
}

function mountAccounts(
  app: Hono<AuthEnv>,
  options: AppOptions,
  context: ApiContext,
): void {
  if (options.team?.invitations !== undefined) {
    app.route(
      '/api/auth/invitation',
      invitationAuthRoutes(options.team.invitations, context),
    );
  }
  if (options.resets !== undefined) {
    app.route('/api/auth/reset', resetRoutes(options.resets, context));
  }
  if (options.cli !== undefined) {
    app.route('/api/auth/cli', cliApprovalRoutes(options.cli.logins));
    app.route('/api/cli', cliRoutes(options.cli, context));
    app.route('/api/account', accountRoutes(options.cli.connections, context));
  }
  app.route('/api/auth', authRoutes(options.auth, context));
  app.route('/api/team', teamRoutes(options.team, context));
  app.route('/api/admin', adminRoutes(options.admin, context));
}

function mountRunners(
  app: Hono<AuthEnv>,
  options: AppOptions,
  context: ApiContext,
): void {
  if (options.runners !== undefined) {
    app.route(
      '/api/runners',
      runnerListRoutes(options.runners, context, options.cliLatestVersion),
    );
  }
  if (options.runnerTokens !== undefined) {
    app.route(
      '/api/runner-tokens',
      runnerTokenRoutes(options.runnerTokens, context),
    );
  }
  if (options.jobs !== undefined) {
    app.route('/api/jobs', jobRoutes(options.jobs, context));
  }
}

function mountSections(
  app: Hono<AuthEnv>,
  options: AppOptions,
  context: ApiContext,
): void {
  app.route('/api/sessions', sessionRoutes(options.sessions, context));
  app.route('/api/skills', skillRoutes(options.skills, context));
  app.route('/api/roles', roleRoutes(options.roles, context));
  if (options.answers !== undefined) {
    app.route('/api/features', answerRoutes(options.answers, context));
  }
  if (options.pullRequests !== undefined) {
    app.route(
      '/api/features',
      pullRequestRoutes(options.pullRequests, context),
    );
  }
  app.route('/api/features', featureRoutes(options.features, context));
  app.route('/api/bugs', bugRoutes(options.features, context));
  app.route('/api/projects', projectRoutes(options.projects, context));
  app.route('/api/git-host', gitHostRoutes(options.gitHost, context));
  app.route('/api/stats', statsRoutes(options.stats, context));
  app.route('/api/frictions', frictionRoutes(options.stats, context));
  if (options.sidebar !== undefined) {
    app.route('/api/sidebar', sidebarRoutes(options.sidebar, context));
  }
  mountRunners(app, options, context);
  mountAccounts(app, options, context);
}

/** Makes browsers check the HTML page on every load, so it always names the current hashed bundles. */
async function revalidateHtml(c: Context, next: Next): Promise<void> {
  await next();
  if (c.res.headers.get('Content-Type')?.startsWith('text/html') === true) {
    c.res.headers.set('Cache-Control', 'no-cache');
  }
}

/** The FactoryDeck HTTP app: the JSON API under `/api/`, the UI everywhere else. */
export function createApp(options: AppOptions): Hono<AuthEnv> {
  const { checkDatabase, uiDir, overview } = options;
  const schemaReady = options.schemaReady ?? (() => true);
  const app = new Hono<AuthEnv>();
  const context = apiContext(checkDatabase, overview.refreshSeconds, {
    schemaReady,
    publicUrl: options.publicUrl,
  });
  const { refreshSeconds, fromDatabase } = context;

  if (options.admin?.githubApp !== undefined) {
    app.get(
      CALLBACK_PATH,
      githubAppCallback(options.admin.githubApp, options.auth, context),
    );
  }
  app.use(
    '/api/*',
    bodySizeGuard(),
    jsonBodyGuard(),
    sessionGuard(options.auth, context),
  );

  app.get('/api/health', async (c) => {
    if (!(await checkDatabase())) {
      return c.json({ status: 'degraded', database: 'unreachable' }, 503);
    }
    return schemaReady()
      ? c.json({ status: 'ok', database: 'ok' })
      : c.json({ status: 'degraded', database: 'migrating' }, 503);
  });
  app.get('/api/overview', async (c) => {
    const period = c.req.query('period');
    const timeZone = c.req.query('tz') ?? '';
    const project = c.req.query('project') || undefined;
    if (!isPeriod(period) || !isTimeZone(timeZone)) {
      return c.json(
        { error: 'Expected period, tz, and optional project query parameters' },
        400,
      );
    }
    const body: OverviewResponse = await fromDatabase(async () => {
      const usage = await overview.load({ period, timeZone, project });
      return {
        status: 'ok',
        refreshSeconds,
        overview: usage,
      };
    });
    return c.json(body, body.status === 'ok' ? 200 : 503);
  });
  mountSections(app, options, context);
  app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));

  if (!existsSync(join(uiDir, 'index.html'))) {
    app.get('*', (c) => c.text('UI not built. Run pnpm build.'));
    return app;
  }
  app.use('*', revalidateHtml);
  app.use('*', serveStatic({ root: uiDir }));
  app.get('*', serveStatic({ root: uiDir, path: 'index.html' }));
  return app;
}
