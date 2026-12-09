import { jiraSite } from './jira-collect.ts';
import type { JiraRequest, JiraTransport } from '../trackers/jira.ts';
import { adfFromText } from '../trackers/jira-adf.ts';
import {
  DEMO_JIRA_EMAIL,
  DEMO_JIRA_SITE,
  DEMO_JIRA_TOKEN,
  type FakeJiraData,
} from '../demo/fake-jira.ts';
import type { FakeJiraTicketData } from '../demo/fake-jira-tickets.ts';

export const NOW = new Date('2026-03-13T10:00:00.000Z');

export function site(tickets: FakeJiraTicketData[]): FakeJiraData {
  const data = jiraSite(tickets, {
    myself: { accountId: 'a1', displayName: 'Bot' },
  });
  return {
    ...data,
    projects: (data.projects ?? []).map((project) =>
      project.key === 'ABC'
        ? {
            ...project,
            workflow: {
              'Needs spec': [
                { id: '21', name: 'Answered', to: 'Ready for agent' },
                { id: '31', name: 'Start', to: 'In Progress' },
                { id: '99', name: 'Nowhere', to: 'Unknown' },
              ],
            },
          }
        : project,
    ),
  };
}

export async function ask(
  transport: JiraTransport,
  request: Pick<JiraRequest, 'method' | 'path'> & Partial<JiraRequest>,
): Promise<{ status: number; body: unknown }> {
  const answer = await transport({
    site: DEMO_JIRA_SITE,
    email: DEMO_JIRA_EMAIL,
    token: DEMO_JIRA_TOKEN,
    ...request,
  });
  return {
    status: answer.status,
    body: answer.body === '' ? undefined : (JSON.parse(answer.body) as unknown),
  };
}

export const ADF = adfFromText('Which format?');
