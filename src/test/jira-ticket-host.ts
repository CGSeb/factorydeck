import type { Clock } from '../trackers/deadline.ts';
import type {
  JiraAnswer,
  JiraRequest,
  JiraTransport,
} from '../trackers/jira.ts';
import type { IssueHost } from '../git-host/issue-host.ts';
import { type AdfDocument, adfFromText } from '../trackers/jira-adf.ts';
import { jiraIssueHost } from '../trackers/jira-issue-host.ts';

export const SITE = 'https://example.atlassian.net';
export const CREDENTIALS = {
  site: SITE,
  email: 'bot@example.com',
  token: 'tok',
};
export const COMMENTS = '/rest/api/3/issue/ABC-45/comment';
export const TRANSITIONS = '/rest/api/3/issue/ABC-45/transitions';
export const BULK = '/rest/api/3/issue/bulkfetch';

export type Reply = JiraAnswer | Error | 'hang';

export function ok(body: unknown, status = 200): JiraAnswer {
  return {
    status,
    headers: {},
    body: body === undefined ? '' : JSON.stringify(body),
  };
}

export type SentRequest = Omit<JiraRequest, 'signal'>;

export function scripted(replies: Reply[]): {
  calls: SentRequest[];
  transport: JiraTransport;
} {
  const calls: SentRequest[] = [];
  const transport: JiraTransport = ({ signal, ...request }) => {
    calls.push(request);
    const reply = replies.shift() ?? new Error('No reply left');
    if (reply === 'hang') {
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          reject(new Error('aborted'));
        });
      });
    }
    return reply instanceof Error
      ? Promise.reject(reply)
      : Promise.resolve(reply);
  };
  return { calls, transport };
}

export function host(
  replies: Reply[],
  clock?: Clock,
): { calls: SentRequest[]; host: IssueHost } {
  const { calls, transport } = scripted(replies);
  return {
    calls,
    host: jiraIssueHost({
      transport,
      credentials: CREDENTIALS,
      reference: 'ABC-45',
      ...(clock === undefined ? {} : { clock }),
    }),
  };
}

export function doc(value: string): AdfDocument {
  return adfFromText(value);
}

export function comment(
  id: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    author: {
      accountId: 'u1',
      displayName: 'Ana',
      accountType: 'atlassian',
    },
    created: '2026-11-30T09:15:00.000+0100',
    body: doc(`Comment ${id}`),
    ...extra,
  };
}

export function page(
  comments: unknown[],
  startAt: number,
  total: number,
): JiraAnswer {
  return ok({ startAt, maxResults: 100, total, comments });
}
