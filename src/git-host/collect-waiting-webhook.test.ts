import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { project } from '../db/schema.ts';
import { writeFakeGitHostData } from '../demo/fake-git-host.ts';
import { fakeCollectionInProcess } from '../demo/fake-git-host-token.ts';
import type { Message } from '../notifications/types.ts';
import { ghIssue, remoteOfRoot } from '../test/git-host.ts';
import { githubData, outcomeContext } from '../test/outcome.ts';
import { addWebhook, deliveriesOf } from '../test/webhooks.ts';
import { collect } from './collect.ts';

const ctx = outcomeContext();

const FIRST = new Date('2026-03-03T08:00:00Z');
const LABELLED_AT = '2026-03-03T09:00:00.000Z';
const SECOND = new Date('2026-03-04T08:00:00Z');

describe('an issue given the needs-spec label found by the collection', () => {
  it('is queued as waiting for the webhooks by the collection after the first full read', async () => {
    const root = await ctx.collected(
      githubData([ghIssue(1, '2026-03-02T08:00:00Z')], []),
      FIRST,
    );
    const remote = await remoteOfRoot(ctx.db(), root);
    const [row] = await ctx
      .db()
      .select({ id: project.id })
      .from(project)
      .where(eq(project.remote, remote));
    if (row === undefined) throw new Error('No project');
    await addWebhook(ctx.db(), row.id, {
      events: ['waiting'],
      createdAt: new Date('2026-03-01T00:00:00Z'),
    });

    await writeFakeGitHostData(
      root,
      githubData(
        [
          ghIssue(1, LABELLED_AT, {
            labels: [
              { name: 'spec', color: 'ededed' },
              { name: 'agent:needs-spec', color: 'ededed' },
            ],
          }),
        ],
        [],
        {
          labelEvents: {
            '1': [
              {
                __typename: 'LabeledEvent',
                createdAt: LABELLED_AT,
                label: { name: 'agent:needs-spec' },
              },
            ],
          },
        },
      ),
    );
    const result = await collect(ctx.db(), {
      ...fakeCollectionInProcess(),
      now: () => SECOND,
    });
    expect(result.failures).toEqual([]);

    const deliveries = await deliveriesOf(ctx.db());
    expect(deliveries.map((delivery) => delivery.eventKey)).toEqual([
      `waiting:1:spec-question:${LABELLED_AT}`,
    ]);
    const message = deliveries[0]?.message as Message;
    expect(message.title).toBe('Waiting for a person · #1 Issue 1');
    expect(message.lines).toEqual(['Spec question']);
  });
});
