import { gitHostProject, project } from '../db/schema.ts';
import { writeFakeGitHostData } from '../demo/fake-git-host.ts';
import { fakeCollectionInProcess } from '../demo/fake-git-host-token.ts';
import { type FakeJiraData, fakeJira } from '../demo/fake-jira.ts';
import type { FakeJiraTicketData } from '../demo/fake-jira-tickets.ts';
import type { FakeJiraWorkflow } from '../demo/fake-jira-writes.ts';
import { everyWay } from '../demo/jira-demo-questions.ts';
import { collect } from '../git-host/collect.ts';
import type { Clock } from '../trackers/deadline.ts';
import type {
  JiraAnswer,
  JiraRequest,
  JiraTransport,
} from '../trackers/jira.ts';
import { T2 } from './git-host.ts';
import {
  type JiraRun,
  jiraFactory,
  jiraProject,
  jiraSite,
} from './jira-collect.ts';
import type { FactoryTracker } from './linear-collect.ts';
import { type OutcomeContext, githubData } from './outcome.ts';

export const STATUS_NAMES = [
  'To Do',
  'Needs spec',
  'Ready for agent',
  'In Progress',
  'In Review',
  'Blocked',
  'Done',
  'Closed',
];

export const OPEN_STATUSES = STATUS_NAMES.filter(
  (name) => name !== 'Done' && name !== 'Closed',
);

const ISSUE = /^\/rest\/api\/3\/issue\/([^/]+)(\/transitions)?$/;

export function closeSite(
  tickets: FakeJiraTicketData[],
  workflow: FakeJiraWorkflow = everyWay(STATUS_NAMES),
  extra: Partial<FakeJiraData> = {},
): FakeJiraData {
  const site = jiraSite(tickets, extra);
  return {
    ...site,
    projects: (site.projects ?? []).map((found) => ({ ...found, workflow })),
  };
}

export async function jiraWith(
  ctx: Pick<OutcomeContext, 'db' | 'work'>,
  requests: Record<string, unknown>[],
  factory: FactoryTracker = {},
): Promise<string> {
  const root = await jiraProject(ctx, factory);
  await writeFakeGitHostData(root, {
    ...githubData([], requests),
    remoteFactory: jiraFactory(factory),
  });
  return root;
}

export function statusOf(data: FakeJiraData, key: string): string | undefined {
  return data.tickets?.find((ticket) => ticket.key === key)?.status;
}

export function closeCalls(calls: readonly JiraRequest[]): string[] {
  return calls.flatMap(({ method, path }) => {
    const matched = ISSUE.exec(path);
    if (matched?.[1] === undefined) return [];
    if (matched[2] === undefined) {
      return method === 'GET' ? [`read ${matched[1]}`] : [];
    }
    return method === 'POST' ? [`move ${matched[1]}`] : [];
  });
}

export async function unclosedOf(
  ctx: Pick<OutcomeContext, 'db'>,
): Promise<string[] | undefined> {
  const [row] = await ctx
    .db()
    .select({ unclosed: gitHostProject.trackerUnclosed })
    .from(gitHostProject);
  return row?.unclosed;
}

export async function slugOf(ctx: Pick<OutcomeContext, 'db'>): Promise<string> {
  const [row] = await ctx.db().select({ slug: project.slug }).from(project);
  return row?.slug ?? '';
}

export async function setUnclosed(
  ctx: Pick<OutcomeContext, 'db'>,
  unclosed: string[],
): Promise<void> {
  await ctx.db().update(gitHostProject).set({ trackerUnclosed: unclosed });
}

export function answering(
  transport: JiraTransport,
  matches: (request: JiraRequest) => boolean,
  answer: (
    request: JiraRequest,
  ) => Promise<JiraAnswer | undefined> | JiraAnswer | undefined | void,
): JiraTransport {
  return async (request) => {
    if (!matches(request)) return transport(request);
    return (await answer(request)) ?? transport(request);
  };
}

export function isRead(key: string): (request: JiraRequest) => boolean {
  return ({ method, path }) =>
    method === 'GET' && path === `/rest/api/3/issue/${key}`;
}

export function isMove(key: string): (request: JiraRequest) => boolean {
  return ({ method, path }) =>
    method === 'POST' && path === `/rest/api/3/issue/${key}/transitions`;
}

export function jiraAnswer(status: number, body: unknown): JiraAnswer {
  return {
    status,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? '' : JSON.stringify(body),
  };
}

export async function collectClosing(
  ctx: Pick<OutcomeContext, 'db' | 'work'>,
  data: FakeJiraData,
  {
    at = T2,
    transport = (inner) => inner,
    jiraClock,
  }: {
    at?: string;
    transport?: (inner: JiraTransport) => JiraTransport;
    jiraClock?: Clock;
  } = {},
): Promise<JiraRun> {
  const calls: JiraRequest[] = [];
  const inner = transport(fakeJira(data, () => new Date(at)));
  const result = await collect(ctx.db(), {
    ...fakeCollectionInProcess(),
    jira: (request) => {
      calls.push(request);
      return inner(request);
    },
    ...(jiraClock === undefined ? {} : { jiraClock }),
    now: () => new Date(at),
  });
  return { result, calls };
}
