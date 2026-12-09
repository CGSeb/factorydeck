import { describe, expect, it } from 'vitest';
import type { CollectResult } from './collect.ts';
import { collectReport } from './collect-report.ts';

const FLOW_LINE =
  "Could not remove flow labels of app: Token cannot write to this repository's issues";

function result(extra: Partial<CollectResult> = {}): CollectResult {
  return {
    projects: 1,
    issues: 2,
    requests: 3,
    failures: [],
    missingTokens: [],
    flowLabelFailures: [],
    ticketCloseFailures: [],
    skipped: [],
    ...extra,
  };
}

const CLOSE_LINE =
  "Could not close ENG-12 of app: Linear refused the project's API key.";

describe('collectReport', () => {
  it('prints the skipped Jira keys after the failures, on stderr, and keeps the exit code at 0', () => {
    const keys = Array.from(
      { length: 11 },
      (_, index) => `AB_C-${String(index + 1)}`,
    );
    expect(
      collectReport(
        result({
          skipped: [
            { project: 'desk', name: 'Desk', keys: ['AB_C-1'] },
            { project: 'ops', name: 'Ops', keys },
          ],
          ticketCloseFailures: [CLOSE_LINE],
        }),
      ),
    ).toEqual({
      stdout: [
        'Collected 1 projects: 2 issues and 3 pull or merge requests updated.',
      ],
      stderr: [
        'Skipped 1 Jira ticket of Desk whose keys FactoryDeck cannot read: AB_C-1.',
        `Skipped 11 Jira tickets of Ops whose keys FactoryDeck cannot read: ${keys.slice(0, 10).join(', ')} and 1 more.`,
        CLOSE_LINE,
      ],
      exitCode: 0,
    });
  });

  it('prints a ticket close line on stderr and keeps the exit code at 0', () => {
    expect(
      collectReport(result({ ticketCloseFailures: [CLOSE_LINE] })),
    ).toEqual({
      stdout: [
        'Collected 1 projects: 2 issues and 3 pull or merge requests updated.',
      ],
      stderr: [CLOSE_LINE],
      exitCode: 0,
    });
  });

  it('prints a flow label line on stderr and keeps the exit code at 0', () => {
    expect(collectReport(result({ flowLabelFailures: [FLOW_LINE] }))).toEqual({
      stdout: [
        'Collected 1 projects: 2 issues and 3 pull or merge requests updated.',
      ],
      stderr: [FLOW_LINE],
      exitCode: 0,
    });
  });

  it('prints the collection failures first and exits with 1 when a project failed', () => {
    expect(
      collectReport(
        result({
          failures: [
            {
              project: 'api',
              name: 'API',
              gitHost: 'github',
              tracker: null,
              reason: 'Bad token',
            },
          ],
          missingTokens: [{ project: 'web', name: 'Web' }],
          flowLabelFailures: [FLOW_LINE],
        }),
      ),
    ).toEqual({
      stdout: [
        'Collected 1 projects: 2 issues and 3 pull or merge requests updated.',
        expect.stringContaining('Web'),
      ],
      stderr: [expect.stringContaining('API'), FLOW_LINE],
      exitCode: 1,
    });
  });
});
