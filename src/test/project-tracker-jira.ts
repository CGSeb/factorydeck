import { eq } from 'drizzle-orm';
import { gitHostProject } from '../db/schema.ts';
import { DEMO_JIRA, type FakeJiraData } from '../demo/fake-jira.ts';
import type { JiraRequest } from '../trackers/jira.ts';
import {
  type FactoryValues,
  SHOP,
  collectedProject,
  trackerPath,
} from './project-tracker.ts';
import { h } from './team-status.ts';
import {
  type Answer,
  asManager,
  call,
  createdJira,
  useFakeJira,
} from './trackers.ts';

export const JIRA_STATES = {
  ready: 'Ready',
  working: 'In Progress',
  needs_spec: 'Needs spec',
  review: 'In Review',
  blocked: 'Blocked',
};

type Category = 'new' | 'indeterminate' | 'done';

function statuses(prefix: string, names: [string, Category][]) {
  return names.map(([name, category]) => ({
    id: `${prefix}-${name}`,
    name,
    category,
  }));
}

const ALL: [string, Category][] = [
  ['Ready', 'new'],
  ['Needs spec', 'new'],
  ['In Progress', 'indeterminate'],
  ['In Review', 'indeterminate'],
  ['Blocked', 'indeterminate'],
  ['Done', 'done'],
];

export const JIRA_DATA: FakeJiraData = {
  ...DEMO_JIRA,
  projects: [
    {
      id: '10000',
      key: 'ABC',
      name: 'Alpha',
      issueTypes: [
        {
          id: '10001',
          name: 'Task',
          statuses: statuses(
            'task',
            ALL.filter(([name]) => name !== 'Blocked'),
          ),
        },
        {
          id: '10002',
          name: 'Sub-task',
          subtask: true,
          statuses: statuses('sub', [
            ['Blocked', 'indeterminate'],
            ['In Progress', 'new'],
          ]),
        },
      ],
    },
    {
      id: '10010',
      key: 'OPS',
      name: 'Operations',
      issueTypes: [
        {
          id: '10011',
          name: 'Task',
          statuses: statuses('ops', [
            ['Ready', 'new'],
            ['In Progress', 'indeterminate'],
            ['In Review', 'indeterminate'],
            ['Closed', 'done'],
          ]),
        },
      ],
    },
  ],
  labels: ['backend', 'factory'],
};

export const JIRA_FACTORY = {
  kind: 'jira',
  team: null,
  project: null,
  label: null,
  done: 'Done',
  states: JIRA_STATES,
};

export interface JiraSetUp {
  calls: JiraRequest[];
  cookie: string;
  connection: number;
  id: number;
}

export async function setUpJira(
  values: FactoryValues = {},
  data: FakeJiraData = JIRA_DATA,
): Promise<JiraSetUp> {
  const calls = useFakeJira(data);
  const cookie = await asManager();
  const connection = await createdJira(cookie);
  calls.length = 0;
  const id = await collectedProject({
    kind: 'jira',
    states: JIRA_STATES,
    ...values,
  });
  return { calls, cookie, connection, id };
}

export function pathsOf(calls: JiraRequest[]): string[] {
  return calls.map(({ path, query }) => {
    const search = new URLSearchParams(query ?? {}).toString();
    return search === '' ? path : `${path}?${search}`;
  });
}

export async function setFactory(
  values: Partial<typeof gitHostProject.$inferInsert>,
): Promise<void> {
  await h.db
    .update(gitHostProject)
    .set(values)
    .where(eq(gitHostProject.remote, SHOP));
}

export const SEARCH = '/rest/api/3/project/search';
export const LABELS = '/rest/api/3/label';
export const STATUSES = '/rest/api/3/project/ABC/statuses';

export function options(
  cookie: string,
  id: number | string,
  query: string,
): Promise<Answer> {
  return call('GET', `${trackerPath(id)}/options${query}`, cookie);
}
