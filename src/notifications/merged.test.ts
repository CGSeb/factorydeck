import { describe, expect, it } from 'vitest';
import {
  FIRST_RUN,
  MINUTE,
  SECOND_RUN,
  issue,
  merged,
  mergedSaves,
  ticket,
} from '../test/merged-saves.ts';
import { addWebhook, later } from '../test/webhooks.ts';

const t = mergedSaves();
const AT = later(MINUTE, FIRST_RUN);

describe('the message of a merged pull request', () => {
  it('names the request, the issue it closes, its stage and links', async () => {
    await addWebhook(t.db(), t.projectId());
    await t.firstRead();

    await t.save({ startedAt: SECOND_RUN, requests: [merged(34, AT, ['12'])] });

    expect(await t.messages()).toEqual([
      {
        title: 'Merged · Pull request #34 Request 34',
        lines: ['Closes #12 Issue 12', 'Merged without a person'],
        links: [
          { label: 'Open #12', path: '/features/12?project=shop' },
          {
            label: 'Open the pull request',
            url: 'https://github.com/owner/shop/pull/34',
          },
        ],
        data: {
          request: {
            number: 34,
            title: 'Request 34',
            url: 'https://github.com/owner/shop/pull/34',
          },
          issues: [{ reference: '12', title: 'Issue 12' }],
          issueCount: 1,
          stage: 'merged',
        },
      },
    ]);
  });

  it('sends nothing for a request closing no collected issue, or merged without a merge time', async () => {
    await addWebhook(t.db(), t.projectId());
    await t.firstRead();

    await t.save({
      startedAt: SECOND_RUN,
      requests: [
        merged(34, AT, []),
        merged(35, AT, ['99']),
        merged(36, null, ['12']),
      ],
    });

    expect(await t.keys()).toEqual([]);
  });

  it('queues a merge into another branch closing an issue', async () => {
    await addWebhook(t.db(), t.projectId());
    await t.firstRead();

    await t.save({
      startedAt: SECOND_RUN,
      requests: [merged(34, AT, ['12'], { headBranch: 'release/next' })],
    });

    expect(await t.keys()).toHaveLength(1);
  });

  it('names a GitLab merge request', async () => {
    await addWebhook(t.db(), t.projectId());
    await t.save({
      startedAt: FIRST_RUN,
      replace: true,
      gitHost: 'gitlab',
      issues: [issue(12)],
    });

    await t.save({
      startedAt: SECOND_RUN,
      gitHost: 'gitlab',
      requests: [
        merged(34, AT, ['12'], {
          url: 'https://gitlab.com/owner/shop/-/merge_requests/34',
        }),
      ],
    });

    const [message] = await t.messages();
    expect(message?.title).toBe('Merged · Merge request !34 Request 34');
    expect(message?.links.at(-1)).toEqual({
      label: 'Open the merge request',
      url: 'https://gitlab.com/owner/shop/-/merge_requests/34',
    });
  });

  it("names a Linear project's key and links a bug to its page", async () => {
    await addWebhook(t.db(), t.projectId());
    await t.save({
      startedAt: FIRST_RUN,
      replace: true,
      issues: [
        ticket('ENG-3'),
        issue(12, { labels: [{ name: 'Bug', color: null }] }),
      ],
    });

    await t.save({
      startedAt: SECOND_RUN,
      requests: [merged(34, AT, ['ENG-3', '12'])],
    });

    const [message] = await t.messages();
    expect(message?.lines).toEqual([
      'Closes #12 Issue 12',
      'Closes ENG-3 Ticket ENG-3',
      'Merged without a person',
    ]);
    expect(message?.links[0]).toEqual({
      label: 'Open #12',
      path: '/bugs/12?project=shop',
    });
    expect(message?.data['issues']).toEqual([
      { reference: '12', title: 'Issue 12' },
      { reference: 'ENG-3', title: 'Ticket ENG-3' },
    ]);
  });

  it('gives the stage of the first issue with this request as the merged one', async () => {
    await addWebhook(t.db(), t.projectId());
    const needsSpec = {
      label: 'agent:needs-spec',
      added: true,
      at: AT.toISOString(),
    };
    await t.save({
      startedAt: FIRST_RUN,
      replace: true,
      issues: [issue(12, { labelEvents: [needsSpec] }), issue(13)],
    });
    const refused = {
      score: 60,
      threshold: 80,
      rounds: 1,
      gatesPassed: true,
      at: later(2 * MINUTE, FIRST_RUN).toISOString(),
    };

    await t.save({
      startedAt: SECOND_RUN,
      requests: [
        merged(34, AT, ['12']),
        merged(35, later(3 * MINUTE, FIRST_RUN), ['12']),
        merged(36, later(4 * MINUTE, FIRST_RUN), ['13'], {
          report: refused,
          reports: [refused],
        }),
      ],
    });

    expect(
      (await t.messages()).map((message) => message.data['stage']),
    ).toEqual(['merged', 'merged-after-person', 'merged-by-person']);
  });

  it('still saves the collection and queues a cut message for long titles and many issues', async () => {
    await addWebhook(t.db(), t.projectId());
    const long = '€'.repeat(3000);
    const issues = Array.from({ length: 30 }, (_, index) =>
      issue(index + 1, { title: long }),
    );
    await t.save({ startedAt: FIRST_RUN, replace: true, issues });

    await t.save({
      startedAt: SECOND_RUN,
      requests: [
        merged(
          34,
          AT,
          issues.map((_, index) => String(index + 1)),
          { title: long },
        ),
      ],
    });

    const [message] = await t.messages();
    expect(message?.title).toHaveLength(200);
    expect(message?.lines).toHaveLength(5);
    expect(message?.lines[0]).toHaveLength(500);
    expect(message?.data['issueCount']).toBe(30);
    expect(await t.syncedFrom()).toEqual(SECOND_RUN);
  });
});
