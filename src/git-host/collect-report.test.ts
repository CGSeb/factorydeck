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
    ...extra,
  };
}

const CLOSE_LINE =
  "Could not close ENG-12 of app: Linear refused the project's API key.";

describe('collectReport', () => {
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
