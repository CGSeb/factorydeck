import type { FakeGitHostData } from './fake-git-host.ts';
import { DEMO_JIRA_FACTORY, EXAMPLE_JIRA } from './jira-demo.ts';

export const DEMO_JIRA_REQUEST_BRANCH = 'feat/abc-12-export';
export const DEMO_JIRA_MERGED_BRANCH = 'feat/abc-13-feedback';

export function demoJiraGitHub(now: Date): FakeGitHostData {
  const at = (hours: number) =>
    new Date(now.getTime() - hours * 3_600_000).toISOString();
  return {
    host: 'github',
    repository: `example-org/${EXAMPLE_JIRA}`,
    issues: [],
    requests: [
      {
        number: 1,
        title: 'Search filters',
        state: 'OPEN',
        isDraft: false,
        headRefName: DEMO_JIRA_REQUEST_BRANCH,
        url: `https://github.com/example-org/${EXAMPLE_JIRA}/pull/1`,
        createdAt: at(20),
        mergedAt: null,
        closedAt: null,
        updatedAt: at(2),
        body: '',
        closingIssuesReferences: [],
        statusCheckRollup: [
          {
            __typename: 'CheckRun',
            status: 'COMPLETED',
            conclusion: 'SUCCESS',
          },
        ],
        comments: [],
      },
      {
        number: 2,
        title: 'Filter feedback form',
        state: 'MERGED',
        isDraft: false,
        headRefName: DEMO_JIRA_MERGED_BRANCH,
        url: `https://github.com/example-org/${EXAMPLE_JIRA}/pull/2`,
        createdAt: at(30),
        mergedAt: at(5),
        closedAt: at(5),
        updatedAt: at(5),
        body: '',
        closingIssuesReferences: [],
        statusCheckRollup: [
          {
            __typename: 'CheckRun',
            status: 'COMPLETED',
            conclusion: 'SUCCESS',
          },
        ],
        comments: [],
      },
    ],
    factory: DEMO_JIRA_FACTORY,
  };
}
