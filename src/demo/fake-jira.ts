import { z } from 'zod';
import type {
  JiraAnswer,
  JiraRequest,
  JiraTransport,
} from '../trackers/jira.ts';

const StatusSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.enum(['new', 'indeterminate', 'done']),
});

const IssueTypeSchema = z.object({
  id: z.string(),
  name: z.string(),
  statuses: z.array(StatusSchema),
});

const ProjectSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  issueTypes: z.array(IssueTypeSchema),
});

export const FAKE_JIRA_HANG = 'hang';

export const FakeJiraSchema = z.object({
  site: z.string(),
  email: z.string(),
  token: z.string(),
  myself: z.object({ accountId: z.string(), displayName: z.string() }),
  projects: z.array(ProjectSchema),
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
  myself: { accountId: 'account-demo', displayName: 'Demo Manager' },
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
});

const JSON_HEADERS = { 'content-type': 'application/json' };

function json(status: number, body: unknown): JiraAnswer {
  return { status, headers: JSON_HEADERS, body: JSON.stringify(body) };
}

function errorAnswer(status: number, message: string): JiraAnswer {
  return json(status, { errorMessages: [message], errors: {} });
}

function never(signal: AbortSignal | undefined): Promise<JiraAnswer> {
  return new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => {
      reject(new Error('aborted'));
    });
  });
}

const PROJECT_PATH = /^\/rest\/api\/3\/project\/([^/]+)$/;

function pathAnswer(data: FakeJira, path: string): JiraAnswer {
  if (path === '/rest/api/3/myself') {
    return json(200, {
      accountId: data.myself.accountId,
      displayName: data.myself.displayName,
      active: true,
    });
  }
  const projectKey = PROJECT_PATH.exec(path)?.[1];
  if (projectKey !== undefined) {
    const key = decodeURIComponent(projectKey).toUpperCase();
    const project = data.projects.find((known) => known.key === key);
    if (project === undefined) {
      return errorAnswer(404, `No project could be found with key '${key}'.`);
    }
    return json(200, { id: project.id, key: project.key, name: project.name });
  }
  return errorAnswer(404, 'Not found');
}

export function fakeJira(input: FakeJiraData): JiraTransport {
  return (request: JiraRequest) => {
    const data = FakeJiraSchema.parse(input);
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
    const forced = data.answers[request.path];
    if (forced === FAKE_JIRA_HANG) return never(request.signal);
    if (forced !== undefined) {
      return Promise.resolve(
        errorAnswer(forced, `Forced status ${String(forced)}`),
      );
    }
    return Promise.resolve(pathAnswer(data, request.path));
  };
}
