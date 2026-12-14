import { type Handler, Hono } from 'hono';
import { type IssueKind, isIssueKind } from '../git-host/kind.ts';
import type { AutonomyQuery } from '../stats/autonomy.ts';
import type { BugQuery } from '../stats/bugs.ts';
import type { FlowQuery } from '../stats/flow.ts';
import type { JobQuery } from '../stats/jobs.ts';
import type { QualityQuery } from '../stats/quality.ts';
import type {
  AutonomyStats,
  BugStats,
  FlowStats,
  JobStats,
  QualityStats,
  WaitingList,
} from '../stats/types.ts';
import type { ApiContext } from './api-context.ts';
import type { FrictionSource } from './friction-routes.ts';
import {
  INVALID_QUERY,
  answerLoaded,
  periodRoute,
  skillQuery,
} from './route-helpers.ts';

export interface StatsSource extends FrictionSource {
  autonomy: (query: AutonomyQuery) => Promise<AutonomyStats>;
  quality: (query: QualityQuery) => Promise<QualityStats>;
  flow: (query: FlowQuery) => Promise<FlowStats>;
  bugs: (query: BugQuery) => Promise<BugStats>;
  jobs: (query: JobQuery) => Promise<JobStats>;
  waiting: (
    project: string | undefined,
    kind?: IssueKind,
  ) => Promise<WaitingList>;
}

export const INVALID_KIND = { error: 'Expected kind to be feature or bug' };

type Read = (name: string) => string | undefined;

function kindQuery(read: Read): IssueKind | undefined | null {
  const kind = read('kind');
  if (kind === undefined) return undefined;
  return isIssueKind(kind) ? kind : null;
}

function statsQuery(read: Read): AutonomyQuery | undefined | null {
  const query = skillQuery(read);
  if (query === undefined) return undefined;
  const kind = kindQuery(read);
  if (kind === null) return null;
  return kind === undefined ? query : { ...query, kind };
}

export function statsRoutes(stats: StatsSource, context: ApiContext): Hono {
  const routes = new Hono();
  const statsRoute =
    (load: (query: AutonomyQuery) => Promise<object>): Handler =>
    async (c) => {
      const query = statsQuery((name) => c.req.query(name));
      if (query === undefined) return c.json(INVALID_QUERY, 400);
      if (query === null) return c.json(INVALID_KIND, 400);
      return answerLoaded(c, context, () => load(query));
    };
  routes.get(
    '/autonomy',
    statsRoute(async (query) => ({ autonomy: await stats.autonomy(query) })),
  );
  routes.get(
    '/quality',
    statsRoute(async (query) => ({ quality: await stats.quality(query) })),
  );
  routes.get(
    '/flow',
    statsRoute(async (query) => ({ flow: await stats.flow(query) })),
  );
  routes.get(
    '/bugs',
    periodRoute(context, async (query) => ({ bugs: await stats.bugs(query) })),
  );
  routes.get(
    '/jobs',
    periodRoute(context, async (query) => ({ jobs: await stats.jobs(query) })),
  );
  routes.get('/waiting', async (c) => {
    const project = c.req.query('project') || undefined;
    const kind = kindQuery((name) => c.req.query(name));
    if (kind === null) return c.json(INVALID_KIND, 400);
    return answerLoaded(c, context, async () => ({
      waiting: await stats.waiting(project, kind),
    }));
  });
  return routes;
}
