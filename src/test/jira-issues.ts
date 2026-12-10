import type {
  JiraAnswer,
  JiraRequest,
  JiraTransport,
} from '../trackers/jira.ts';
import { jiraClient } from '../trackers/jira-client.ts';
import {
  jiraIssueReader,
  type JiraIssueReader,
} from '../trackers/jira-issues.ts';
import { T0, T2 } from './git-host.ts';
import { STATUS_NAMES, statusId } from './jira-collect.ts';

export const CREDENTIALS = {
  site: 'https://example.atlassian.net',
  email: 'demo@example.com',
  token: 'jira_api_demo_factorydeck',
};

export const MAPPED = new Set(['Ready for agent', 'Needs spec', 'Blocked']);
export const CATEGORIES = new Map([
  ['1', 'new'],
  ['2', 'new'],
  ['3', 'new'],
  ['4', 'indeterminate'],
  ['6', 'indeterminate'],
  ['7', 'done'],
  ['8', 'done'],
]);

export interface JiraSearchIssue {
  id: string;
  key: string;
  fields: Record<string, unknown>;
}

export function readerOn(
  transport: JiraTransport,
  label: string | null = null,
): { reader: JiraIssueReader; calls: JiraRequest[] } {
  const calls: JiraRequest[] = [];
  const reader = jiraIssueReader({
    client: jiraClient({
      transport: (request) => {
        calls.push(request);
        return transport(request);
      },
      credentials: CREDENTIALS,
    }),
    filters: { key: 'ABC', label },
    startedAt: new Date(T2),
    site: CREDENTIALS.site,
    mapped: MAPPED,
    categories: CATEGORIES,
    names: STATUS_NAMES,
  });
  return { reader, calls };
}

export function ok(body: unknown): Promise<JiraAnswer> {
  return Promise.resolve({
    status: 200,
    headers: {},
    body: JSON.stringify(body),
  });
}

export function issue(number: number, status = 'To Do'): JiraSearchIssue {
  return {
    id: String(number),
    key: `ABC-${String(number)}`,
    fields: {
      status: {
        id: statusId(status),
        name: status,
        statusCategory: { key: 'new' },
      },
      created: T0,
      project: { key: 'ABC' },
    },
  };
}
