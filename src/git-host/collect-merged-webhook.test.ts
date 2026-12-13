import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { project } from '../db/schema.ts';
import { writeFakeGitHostData } from '../demo/fake-git-host.ts';
import { fakeCollectionInProcess } from '../demo/fake-git-host-token.ts';
import type { Message } from '../notifications/types.ts';
import { remoteOfRoot } from '../test/git-host.ts';
import {
  githubData,
  labelled,
  merged,
  outcomeContext,
} from '../test/outcome.ts';
import { addWebhook, deliveriesOf } from '../test/webhooks.ts';
import { collect } from './collect.ts';

const ctx = outcomeContext();

const FIRST = new Date('2026-03-03T08:00:00Z');
const MERGED_AT = '2026-03-03T09:00:00.000Z';
const SECOND = new Date('2026-03-04T08:00:00Z');

describe('a merged pull request found by the collection', () => {
  it('is queued for the webhooks by the collection after the first full read', async () => {
    const root = await ctx.collected(
      githubData([labelled(1, 'spec', 'agent:review')], []),
      FIRST,
    );
    const remote = await remoteOfRoot(ctx.db(), root);
    const [row] = await ctx
      .db()
      .select({
        id: project.id,
        slug: project.slug,
        since: project.notifySince,
      })
      .from(project)
      .where(eq(project.remote, remote));
    if (row === undefined) throw new Error('No project');
    expect(row.since).toEqual(FIRST);
    await addWebhook(ctx.db(), row.id, {
      createdAt: new Date('2026-03-01T00:00:00Z'),
    });
    expect(await deliveriesOf(ctx.db())).toEqual([]);

    await writeFakeGitHostData(
      root,
      githubData(
        [{ ...labelled(1, 'spec'), state: 'CLOSED', closedAt: MERGED_AT }],
        [
          {
            ...merged(3, [1]),
            mergedAt: MERGED_AT,
            closedAt: MERGED_AT,
            updatedAt: MERGED_AT,
          },
        ],
      ),
    );
    const result = await collect(ctx.db(), {
      ...fakeCollectionInProcess(),
      now: () => SECOND,
    });
    expect(result.failures).toEqual([]);

    const deliveries = await deliveriesOf(ctx.db());
    expect(deliveries.map((delivery) => delivery.eventKey)).toEqual([
      `merged:3:${MERGED_AT}`,
    ]);
    const message = deliveries[0]?.message as Message;
    expect(message.title).toBe('Merged · Pull request #3 Request 3');
    expect(message.lines).toEqual([
      'Closes #1 Issue 1',
      'Merged without a person',
    ]);
    expect(message.links[0]).toEqual({
      label: 'Open #1',
      path: `/features/1?project=${encodeURIComponent(row.slug)}`,
    });
  });
});
