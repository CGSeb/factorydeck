import type { FakeGitHostData } from './fake-git-host.ts';
import { DEMO_LINEAR_FACTORY, EXAMPLE_TICKETS } from './linear-demo.ts';

export const DEMO_LINEAR_REQUEST_BRANCH = 'feat/eng-103-export';

export function demoLinearGitHub(now: Date): FakeGitHostData {
  const at = (hours: number) =>
    new Date(now.getTime() - hours * 3_600_000).toISOString();
  return {
    host: 'github',
    repository: `example-org/${EXAMPLE_TICKETS}`,
    issues: [],
    requests: [
      {
        number: 1,
        title: 'Export results to CSV',
        state: 'OPEN',
        isDraft: false,
        headRefName: DEMO_LINEAR_REQUEST_BRANCH,
        url: `https://github.com/example-org/${EXAMPLE_TICKETS}/pull/1`,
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
    ],
    factory: DEMO_LINEAR_FACTORY,
  };
}
