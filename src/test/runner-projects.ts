import type { Answer } from './jobs.ts';
import { TOKENS, type RunnerTokenTest } from './runner-tokens.ts';

export const FORMAT = {
  error: 'Projects must be "all" or a list of project ids',
  field: 'projects',
};
export const EMPTY = {
  error: 'Select at least one project',
  field: 'projects',
};

export const SHOP_LIST = (id: number): { id: number; name: string }[] => [
  { id, name: 'shop' },
];

export interface ListedRunner {
  id: number;
  ownProjects: unknown;
  allowedProjects: unknown;
}

export interface ProjectRoutes {
  put: (path: string, body: unknown, cookie?: string | null) => Promise<Answer>;
  create: (body: unknown) => Promise<Answer>;
  tokenProjects: (id: number) => Promise<unknown>;
  runnerProjects: (id: number) => Promise<ListedRunner | undefined>;
  claimedIssue: (
    token: string,
    name: string,
    instance: string,
  ) => Promise<number | undefined>;
}

function items(body: unknown, key: string): unknown[] {
  const list: unknown =
    typeof body === 'object' && body !== null ? Reflect.get(body, key) : [];
  return Array.isArray(list) ? list : [];
}

function entry(item: unknown, key: string): unknown {
  return typeof item === 'object' && item !== null
    ? Reflect.get(item, key)
    : undefined;
}

export function projectRoutes(t: RunnerTokenTest): ProjectRoutes {
  return {
    put: (path, body, cookie) =>
      t.request(path, {
        method: 'PUT',
        body,
        ...(cookie === undefined ? {} : { cookie }),
      }),
    create: (body) => t.request(TOKENS, { method: 'POST', body }),
    tokenProjects: async (id) => {
      const tokens = items((await t.request(TOKENS)).body, 'tokens');
      return entry(
        tokens.find((token) => entry(token, 'id') === id),
        'projects',
      );
    },
    runnerProjects: async (id) => {
      const runners = items((await t.request('/api/runners')).body, 'runners');
      const found = runners.find((item) => entry(item, 'id') === id);
      if (found === undefined) return undefined;
      return {
        id,
        ownProjects: entry(found, 'ownProjects'),
        allowedProjects: entry(found, 'allowedProjects'),
      };
    },
    claimedIssue: async (token, name, instance) => {
      const answer = await t.withToken(token, '/api/cli/runner/claim', {
        runner: name,
        body: { instance },
      });
      const issue = entry(entry(answer.body, 'run'), 'issue');
      return typeof issue === 'number' ? issue : undefined;
    },
  };
}
