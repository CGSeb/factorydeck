import { isJson, jsonOf } from '../git-host/parse.ts';
import { withoutTrailing } from '../text/trailing.ts';
import type { Clock } from './deadline.ts';
import {
  JIRA_UNREACHABLE,
  type JiraAnswer,
  type JiraCredentials,
  type JiraTransport,
  isJiraSuccess,
  jiraSend,
} from './jira.ts';

export const JIRA_READ_TIMEOUT_MS = 30_000;
export const JIRA_MAX_REQUESTS = 400;

export const JIRA_TOKEN_UNREADABLE =
  'The Jira API token cannot be decrypted: set it again.';
export const JIRA_CREDENTIALS_REFUSED =
  "Jira refused the connection's email and API token.";
export const JIRA_READ_RATE_LIMITED =
  "Jira's rate limit is reached; the next collection will try again.";
export const JIRA_TOO_MANY_REQUESTS = `Jira has more tickets than one collection reads (${String(JIRA_MAX_REQUESTS)} requests); add a Jira label filter.`;

export class JiraReadFailure extends Error {}

export function jiraRefused(message: string): string {
  return `Jira refused the request: ${withoutTrailing(message, '.')}.`;
}

export function jiraRenamed(key: string, renamed: string): string {
  return `Jira project ${key} is now ${renamed}: update the project key in FactoryDeck and docs/agents/factory.yml.`;
}

function firstText(values: readonly unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return undefined;
}

export function jiraRefusal({ status, body }: JiraAnswer): string {
  const parsed = jsonOf(body);
  const messages = isJson(parsed) ? parsed['errorMessages'] : undefined;
  const errors = isJson(parsed) ? parsed['errors'] : undefined;
  return (
    (Array.isArray(messages) ? firstText(messages) : undefined) ??
    (isJson(errors) ? firstText(Object.values(errors)) : undefined) ??
    `HTTP ${String(status)}`
  );
}

export function jiraReadFailure(
  answer: JiraAnswer,
  notFound?: string,
): string | undefined {
  if (isJiraSuccess(answer)) return undefined;
  const { status } = answer;
  if (status === 401) return JIRA_CREDENTIALS_REFUSED;
  if (status === 404 && notFound !== undefined) return notFound;
  if (status === 429) return JIRA_READ_RATE_LIMITED;
  if (status >= 500) return JIRA_UNREACHABLE;
  return jiraRefused(jiraRefusal(answer));
}

export interface JiraRead {
  method: 'GET' | 'POST';
  path: string;
  query?: Record<string, string>;
  body?: unknown;
  notFound?: string;
}

export interface JiraClient {
  read: (request: JiraRead) => Promise<unknown>;
}

export interface JiraClientOptions {
  transport: JiraTransport;
  credentials: JiraCredentials;
  clock?: Clock;
  timeoutMs?: number;
  limit?: number;
}

export function jiraClient({
  transport,
  credentials,
  clock,
  timeoutMs = JIRA_READ_TIMEOUT_MS,
  limit = JIRA_MAX_REQUESTS,
}: JiraClientOptions): JiraClient {
  const target = {
    transport,
    credentials,
    timeoutMs,
    ...(clock === undefined ? {} : { clock }),
  };
  let count = 0;
  return {
    read: async ({ notFound, ...request }) => {
      if (count >= limit) throw new JiraReadFailure(JIRA_TOO_MANY_REQUESTS);
      count += 1;
      const sent = await jiraSend(target, request, {
        unreachable: JIRA_UNREACHABLE,
        of: (answer) => jiraReadFailure(answer, notFound),
      });
      if (!sent.ok) throw new JiraReadFailure(sent.failure);
      const parsed = jsonOf(sent.answer.body);
      if (parsed === undefined) throw new JiraReadFailure(JIRA_UNREACHABLE);
      return parsed;
    },
  };
}
