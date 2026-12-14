import { Hono } from 'hono';
import type { BugList, BugListResponse } from '../bugs/types.ts';
import {
  type FeatureDetail,
  type FeatureList,
  type FeatureListResponse,
  type FeatureQuery,
  type FeatureResponse,
  INVALID_VERSION,
  issueNumber,
} from '../features/types.ts';
import { parseReference } from '../issues/reference.ts';
import { milestoneFilter } from '../git-host/issue-milestones.ts';
import { type ListKind, isListKind } from '../git-host/kind.ts';
import type { ApiContext } from './api-context.ts';
import {
  INVALID_QUERY,
  answerLoaded,
  periodRoute,
  skillQuery,
} from './route-helpers.ts';

export interface FeatureSource {
  list: (query: FeatureQuery) => Promise<FeatureList>;
  detail: (
    key: { project: string; reference: string },
    query: FeatureQuery & { version?: number | undefined },
  ) => Promise<FeatureDetail | typeof INVALID_VERSION | undefined>;
  bugs: (query: FeatureQuery) => Promise<BugList>;
}

function withFilters(
  query: FeatureQuery,
  kind: ListKind | undefined,
  milestone: string | undefined,
): FeatureQuery {
  return {
    ...query,
    ...(kind === undefined ? {} : { kind }),
    ...(milestone === undefined ? {} : { milestone }),
  };
}

function invalidVersion(refreshSeconds: number): FeatureResponse {
  return {
    status: 'invalid-version',
    error: 'Expected version to be a version of a bug, from 1 to its count',
    refreshSeconds,
  };
}

export function featureRoutes(
  features: FeatureSource,
  context: ApiContext,
): Hono {
  const { refreshSeconds, fromDatabase } = context;
  const routes = new Hono();
  routes.get('/', async (c) => {
    const query = skillQuery((name) => c.req.query(name));
    const kind = c.req.query('kind');
    const milestone = milestoneFilter(c.req.query('milestone'));
    if (query === undefined) return c.json(INVALID_QUERY, 400);
    if (kind !== undefined && !isListKind(kind)) {
      return c.json(
        { error: 'Expected kind to be feature, bug or not-bug' },
        400,
      );
    }
    return answerLoaded<FeatureListResponse>(c, context, async () => ({
      list: await features.list(withFilters(query, kind, milestone)),
    }));
  });
  routes.get('/:number', async (c) => {
    const query = skillQuery((name) => c.req.query(name));
    const reference = parseReference(c.req.param('number'));
    const project = query?.project;
    if (query === undefined || reference === null || project === undefined) {
      return c.json(
        { error: 'Expected an issue number, period, tz and project' },
        400,
      );
    }
    const raw = c.req.query('version');
    const version = raw === undefined ? undefined : issueNumber(raw);
    if (raw !== undefined && version === undefined) {
      return c.json(invalidVersion(refreshSeconds), 400);
    }
    const body: FeatureResponse = await fromDatabase(async () => {
      const feature = await features.detail(
        { project, reference },
        {
          ...query,
          version,
        },
      );
      if (feature === INVALID_VERSION) return invalidVersion(refreshSeconds);
      return feature === undefined
        ? { status: 'not-found', refreshSeconds }
        : { status: 'ok', refreshSeconds, feature };
    });
    const code = {
      ok: 200,
      'not-found': 404,
      'invalid-version': 400,
      unreachable: 503,
    } as const;
    return c.json(body, code[body.status]);
  });
  return routes;
}

export function bugRoutes(features: FeatureSource, context: ApiContext): Hono {
  const routes = new Hono();
  routes.get(
    '/',
    periodRoute<BugListResponse>(context, async (query) => ({
      list: await features.bugs(query),
    })),
  );
  return routes;
}
