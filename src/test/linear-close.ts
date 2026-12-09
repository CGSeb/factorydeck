import { project } from '../db/schema.ts';
import { writeFakeGitHostData } from '../demo/fake-git-host.ts';
import { type FakeLinearData, fakeLinear } from '../demo/fake-linear.ts';
import type {
  LinearAnswer,
  LinearRequest,
  LinearTransport,
} from '../trackers/linear.ts';
import { ghRequest, success } from './git-host.ts';
import {
  type FactoryTracker,
  linearFactory,
  linearProject,
  operations,
} from './linear-collect.ts';
import { type OutcomeContext, githubData } from './outcome.ts';

export const MERGED_AT = '2026-03-03T10:00:00Z';
export const CLOSED_AT = '2026-03-04T10:00:00Z';
export const REOPENED_AT = '2026-03-04T12:00:00Z';
const MOVED_AT = new Date('2026-03-05T11:00:00Z');
const CLOSE_OPERATIONS = new Set([
  'FactoryDeckCloseStates',
  'FactoryDeckCloseTickets',
  'FactoryDeckIssueState',
]);

export function merged(
  number: number,
  key: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return ghRequest(number, [], [success], {
    state: 'MERGED',
    mergedAt: MERGED_AT,
    updatedAt: MERGED_AT,
    headRefName: `feat/${key.toLowerCase()}-work`,
    ...extra,
  });
}

export function closeProjects(ctx: Pick<OutcomeContext, 'db' | 'work'>): {
  linearWith: (
    requests: Record<string, unknown>[],
    factory?: FactoryTracker,
  ) => Promise<string>;
  slugOf: () => Promise<string>;
} {
  return {
    linearWith: async (requests, factory = {}) => {
      const root = await linearProject(ctx, factory);
      await writeFakeGitHostData(root, {
        ...githubData([], requests),
        remoteFactory: linearFactory(factory),
      });
      return root;
    },
    slugOf: async () => {
      const [row] = await ctx.db().select({ slug: project.slug }).from(project);
      return row?.slug ?? '';
    },
  };
}

export function stateOf(data: FakeLinearData, key: string): string | undefined {
  return data.issues?.find(({ identifier }) => identifier === key)?.state;
}

export function closeCalls(calls: readonly LinearRequest[]): string[] {
  return operations(calls).filter((name) => CLOSE_OPERATIONS.has(name));
}

export function moves(calls: readonly LinearRequest[]): LinearRequest[] {
  return calls.filter(
    (call) => operations([call])[0] === 'FactoryDeckIssueState',
  );
}

export function fake(data: FakeLinearData): LinearTransport {
  return fakeLinear(data, () => MOVED_AT);
}

export function answering(
  transport: LinearTransport,
  operation: string,
  answer: (
    request: LinearRequest,
  ) => Promise<LinearAnswer | undefined> | LinearAnswer | undefined | void,
): LinearTransport {
  return async (request) => {
    if (operations([request])[0] !== operation) return transport(request);
    return (await answer(request)) ?? transport(request);
  };
}

export function refusal(
  status: number,
  code: string,
  message: string,
): LinearAnswer {
  return {
    status,
    headers: {},
    body: { errors: [{ message, extensions: { code } }] },
  };
}
