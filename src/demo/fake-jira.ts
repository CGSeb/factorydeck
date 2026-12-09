import { appendFileSync } from 'node:fs';
import { z } from 'zod';
import type {
  JiraAnswer,
  JiraRequest,
  JiraTransport,
} from '../trackers/jira.ts';
import {
  COLOR_NAMES,
  FakeJiraTicketSchema,
  ticketsAnswer,
} from './fake-jira-tickets.ts';
import { FakeJiraVersionSchema, versionJson } from './fake-jira-links.ts';
import {
  FakeJiraTransitionSchema,
  FakeJiraWorkflowSchema,
  ticketReadAnswer,
  ticketWriteAnswer,
} from './fake-jira-writes.ts';

const StatusSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.enum(['new', 'indeterminate', 'done']),
});

const IssueTypeSchema = z.object({
  id: z.string(),
  name: z.string(),
  subtask: z.boolean().default(false),
  statuses: z.array(StatusSchema),
  workflow: z.record(z.string(), z.array(FakeJiraTransitionSchema)).optional(),
});

const ProjectSchema = z.object({
  id: z.string(),
  key: z.string(),
  formerKeys: z.array(z.string()).default([]),
  name: z.string(),
  issueTypes: z.array(IssueTypeSchema),
  versions: z.array(FakeJiraVersionSchema).default([]),
  workflow: FakeJiraWorkflowSchema,
});

export const FAKE_JIRA_HANG = 'hang';
export const FAKE_JIRA_UNREACHABLE = 'unreachable';
export const FAKE_JIRA_RATE_LIMITED = 'rate-limited';
export const FAKE_JIRA_RETRY_AFTER = '30';

export const FakeJiraSchema = z.object({
  site: z.string(),
  email: z.string(),
  token: z.string(),
  myself: z.object({
    accountId: z.string(),
    displayName: z.string().default('FactoryDeck'),
  }),
  projects: z.array(ProjectSchema),
  labels: z.array(z.string()).default([]),
  tickets: z.array(FakeJiraTicketSchema).default([]),
  fail: z.string().optional(),
  log: z.string().optional(),
  answers: z
    .record(
      z.string(),
      z.union([z.number().int().min(200).max(599), z.literal(FAKE_JIRA_HANG)]),
    )
    .default({}),
});

export type FakeJira = z.output<typeof FakeJiraSchema>;

export type FakeJiraData = z.input<typeof FakeJiraSchema>;

export const DEMO_JIRA_SITE = 'https://example.atlassian.net';
export const DEMO_JIRA_EMAIL = 'demo@example.com';
export const DEMO_JIRA_TOKEN = 'jira_api_demo_factorydeck';

const statuses = (key: string) => [
  { id: `${key}-todo`, name: 'To Do', category: 'new' as const },
  {
    id: `${key}-progress`,
    name: 'In Progress',
    category: 'indeterminate' as const,
  },
  { id: `${key}-done`, name: 'Done', category: 'done' as const },
];

export const DEMO_JIRA: FakeJira = FakeJiraSchema.parse({
  site: DEMO_JIRA_SITE,
  email: DEMO_JIRA_EMAIL,
  token: DEMO_JIRA_TOKEN,
  myself: { accountId: 'account-demo' },
  projects: [
    {
      id: '10000',
      key: 'ABC',
      name: 'Alpha',
      issueTypes: [
        { id: '10001', name: 'Task', statuses: statuses('abc') },
        { id: '10002', name: 'Bug', statuses: statuses('abc') },
      ],
    },
    {
      id: '10010',
      key: 'OPS',
      name: 'Operations',
      issueTypes: [{ id: '10011', name: 'Task', statuses: statuses('ops') }],
    },
  ],
  labels: ['backend', 'factory'],
});

const JSON_HEADERS = { 'content-type': 'application/json' };

function json(status: number, body: unknown): JiraAnswer {
  return {
    status,
    headers: JSON_HEADERS,
    body: body === undefined ? '' : JSON.stringify(body),
  };
}

function errorAnswer(status: number, message: string): JiraAnswer {
  const answer = json(status, { errorMessages: [message], errors: {} });
  return status === 429
    ? {
        ...answer,
        headers: { ...answer.headers, 'retry-after': FAKE_JIRA_RETRY_AFTER },
      }
    : answer;
}

function failed(fail: string): Promise<JiraAnswer> {
  if (fail === FAKE_JIRA_UNREACHABLE) {
    return Promise.reject(new TypeError('fetch failed'));
  }
  return Promise.resolve(
    fail === FAKE_JIRA_RATE_LIMITED
      ? errorAnswer(429, 'Rate limit exceeded.')
      : errorAnswer(400, fail),
  );
}

function never(signal: AbortSignal | undefined): Promise<JiraAnswer> {
  return new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => {
      reject(new Error('aborted'));
    });
  });
}

const PROJECT_PATH =
  /^\/rest\/api\/3\/project\/([^/]+?)(\/statuses|\/version)?$/;
const PROJECT_PAGE = 100;
const VERSION_PAGE = 50;
const LABEL_PAGE = 1000;

type Project = FakeJira['projects'][number];

function count(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return value !== undefined && Number.isSafeInteger(parsed) && parsed >= 0
    ? parsed
    : fallback;
}

function page(
  items: readonly unknown[],
  query: Record<string, string>,
  cap: number,
): JiraAnswer {
  const startAt = count(query['startAt'], 0);
  const maxResults = Math.min(count(query['maxResults'], cap), cap);
  const values = items.slice(startAt, startAt + maxResults);
  return json(200, {
    startAt,
    maxResults,
    total: items.length,
    isLast: startAt + values.length >= items.length,
    values,
  });
}

function projectsByKey(data: FakeJira): unknown[] {
  return [...data.projects]
    .sort((left, right) => left.key.localeCompare(right.key, 'en'))
    .map(({ id, key, name }) => ({ id, key, name }));
}

function statusesOf(project: Project): unknown[] {
  return project.issueTypes.map(({ id, name, subtask, statuses }) => ({
    id,
    name,
    subtask,
    statuses: statuses.map((status) => ({
      id: status.id,
      name: status.name,
      statusCategory: {
        key: status.category,
        colorName: COLOR_NAMES[status.category],
      },
    })),
  }));
}

function projectAnswer(
  data: FakeJira,
  encoded: string,
  part: string | undefined,
  query: Record<string, string>,
): JiraAnswer {
  const key = decodeURIComponent(encoded).toUpperCase();
  const project = data.projects.find(
    (known) => known.key === key || known.formerKeys.includes(key),
  );
  if (project === undefined) {
    return errorAnswer(404, `No project could be found with key '${key}'.`);
  }
  if (part === '/version') {
    return page(
      project.versions.map((version) => versionJson(version, project.id)),
      query,
      VERSION_PAGE,
    );
  }
  return json(
    200,
    part === undefined ? { key: project.key } : statusesOf(project),
  );
}

function pathAnswer(
  data: FakeJira,
  input: FakeJiraData,
  { method, path, query = {}, body }: JiraRequest,
  now: Date,
): JiraAnswer {
  const write = ticketWriteAnswer(data, input, {
    method,
    path,
    query,
    body,
    now,
  });
  if (write !== undefined) return json(write.status, write.body);
  const read = ticketReadAnswer(data, { method, path, query });
  if (read !== undefined) return json(read.status, read.body);
  const tickets = ticketsAnswer(data, { path, body }, now);
  if (tickets !== undefined) return json(tickets.status, tickets.body);
  if (path === '/rest/api/3/myself') {
    return json(200, { accountId: data.myself.accountId });
  }
  if (path === '/rest/api/3/project/search') {
    return page(projectsByKey(data), query, PROJECT_PAGE);
  }
  if (path === '/rest/api/3/label') return page(data.labels, query, LABEL_PAGE);
  const project = PROJECT_PATH.exec(path);
  if (project?.[1] !== undefined) {
    return projectAnswer(data, project[1], project[2], query);
  }
  return errorAnswer(404, 'Not found');
}

export function fakeJira(
  input: FakeJiraData,
  now: () => Date = () => new Date(),
): JiraTransport {
  return (request: JiraRequest) => {
    const data = FakeJiraSchema.parse(input);
    if (data.log !== undefined) {
      const { method, path, body } = request;
      appendFileSync(data.log, `${JSON.stringify({ method, path, body })}\n`);
    }
    if (request.site !== data.site) {
      return Promise.reject(new TypeError('fetch failed'));
    }
    if (request.email !== data.email || request.token !== data.token) {
      return Promise.resolve(
        errorAnswer(
          401,
          'Client must be authenticated to access this resource.',
        ),
      );
    }
    if (data.fail !== undefined) return failed(data.fail);
    const forced = data.answers[request.path];
    if (forced === FAKE_JIRA_HANG) return never(request.signal);
    if (forced !== undefined) {
      return Promise.resolve(
        errorAnswer(forced, `Forced status ${String(forced)}`),
      );
    }
    return Promise.resolve(pathAnswer(data, input, request, now()));
  };
}
