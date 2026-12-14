import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { project, trackerConnection } from '../db/schema.ts';
import {
  FAKE_SECRET_KEY,
  fakeCollectionInProcess,
} from '../demo/fake-git-host-token.ts';
import { encryptSecret } from '../team/token-cipher.ts';
import { T0, T2 } from '../test/git-host.ts';
import {
  CLOSED_AT,
  MERGED_AT,
  answering,
  closeCalls,
  closeProjects,
  fake,
  merged,
  moves,
  refusal,
  stateOf,
} from '../test/linear-close.ts';
import {
  STATUSES,
  collectWith,
  storedTickets,
  ticket,
  workspace,
} from '../test/linear-collect.ts';
import { outcomeContext } from '../test/outcome.ts';
import { collect } from './collect.ts';
import type { IssueCli } from './issue-cli.ts';

const ctx = outcomeContext();
const { linearWith, slugOf } = closeProjects(ctx);

describe('closing Linear tickets after the merge, when something fails or changes', () => {
  it('tries a failed move again at the next collection, without failing the collection', async () => {
    await linearWith([merged(20, 'ENG-12'), merged(21, 'ENG-13')]);
    const data = workspace([
      ticket(12, { state: 'In Review' }),
      ticket(13, { state: 'In Review' }),
    ]);
    const transport = answering(
      fake(data),
      'FactoryDeckIssueState',
      (request) =>
        request.variables['id'] === 'issue-13'
          ? refusal(200, 'INTERNAL_ERROR', 'Something broke')
          : undefined,
    );
    const first = await collectWith(ctx, transport);
    expect(first.result.failures).toEqual([]);
    expect(first.result.projects).toBe(1);
    expect(first.result.ticketCloseFailures).toEqual([
      `Could not close ENG-13 of ${await slugOf()}: Linear refused the request: Something broke.`,
    ]);
    expect(stateOf(data, 'ENG-13')).toBe('In Review');
    expect(stateOf(data, 'ENG-12')).toBe('Done');
    const second = await collectWith(ctx, fake(data), '2026-03-06T10:00:00Z');
    expect(second.result.ticketCloseFailures).toEqual([]);
    expect(stateOf(data, 'ENG-13')).toBe('Done');
  });

  it.each([
    [
      'a 401',
      refusal(401, 'AUTHENTICATION_ERROR', 'Authentication required'),
      "Linear refused the project's API key.",
    ],
    [
      'a FORBIDDEN',
      refusal(200, 'FORBIDDEN', 'Forbidden'),
      'Linear refused the request: Forbidden.',
    ],
    [
      'a RATELIMITED',
      refusal(400, 'RATELIMITED', 'Rate limit exceeded'),
      "Linear's rate limit is reached; the next collection will try again.",
    ],
  ])('stops the pass at %s', async (_name, answer, message) => {
    await linearWith([merged(20, 'ENG-12'), merged(21, 'ENG-13')]);
    const data = workspace([
      ticket(12, { state: 'In Review' }),
      ticket(13, { state: 'In Review' }),
    ]);
    const transport = answering(
      fake(data),
      'FactoryDeckIssueState',
      () => answer,
    );
    const { result, calls } = await collectWith(ctx, transport);
    expect(result.failures).toEqual([]);
    expect(result.ticketCloseFailures).toEqual([
      `Could not close ENG-13 of ${await slugOf()}: ${message}`,
    ]);
    expect(
      closeCalls(calls).filter((name) => name === 'FactoryDeckIssueState'),
    ).toHaveLength(1);
    expect(result.ticketCloseFailures.join('\n')).not.toContain(
      String(calls[0]?.key),
    );
  });

  it('closes nothing on a Jira connection', async () => {
    await linearWith([merged(20, 'ENG-12')]);
    await ctx.db().update(trackerConnection).set({ kind: 'jira' });
    const data = workspace([ticket(12, { state: 'In Review' })]);
    const { result, calls } = await collectWith(ctx, fake(data));
    expect(result.ticketCloseFailures).toEqual([]);
    expect(moves(calls)).toEqual([]);
    expect(stateOf(data, 'ENG-12')).toBe('In Review');
  });

  it('stops the pass when Linear does not answer', async () => {
    await linearWith([merged(20, 'ENG-12'), merged(21, 'ENG-13')]);
    const data = workspace([
      ticket(12, { state: 'In Review' }),
      ticket(13, { state: 'In Review' }),
    ]);
    const transport = answering(fake(data), 'FactoryDeckIssueState', () =>
      Promise.reject(new Error('fetch failed')),
    );
    const { result, calls } = await collectWith(ctx, transport);
    expect(result.ticketCloseFailures).toEqual([
      `Could not close ENG-13 of ${await slugOf()}: Linear did not answer.`,
    ]);
    expect(
      closeCalls(calls).filter((name) => name === 'FactoryDeckIssueState'),
    ).toHaveLength(1);
  });

  it('fails every selected ticket when the states cannot be read', async () => {
    await linearWith([merged(20, 'ENG-12'), merged(21, 'ENG-13')]);
    const data = workspace([
      ticket(12, { state: 'In Review' }),
      ticket(13, { state: 'In Review' }),
    ]);
    const transport = answering(fake(data), 'FactoryDeckCloseStates', () =>
      refusal(401, 'AUTHENTICATION_ERROR', 'Authentication required'),
    );
    const { result, calls } = await collectWith(ctx, transport);
    const slug = await slugOf();
    expect(result.ticketCloseFailures).toEqual([
      `Could not close ENG-13 of ${slug}: Linear refused the project's API key.`,
      `Could not close ENG-12 of ${slug}: Linear refused the project's API key.`,
    ]);
    expect(closeCalls(calls)).toEqual(['FactoryDeckCloseStates']);
  });

  it('attempts at most 20 tickets, the most recently merged first, then the highest key', async () => {
    const numbers = Array.from({ length: 25 }, (_, index) => index + 1);
    await linearWith(
      numbers.map((number) =>
        merged(100 + number, `ENG-${String(number)}`, {
          mergedAt: number <= 5 ? '2026-03-04T10:00:00Z' : MERGED_AT,
        }),
      ),
    );
    const data = workspace(
      numbers.map((number) => ticket(number, { state: 'In Review' })),
    );
    const transport = answering(fake(data), 'FactoryDeckIssueState', () =>
      refusal(200, 'INTERNAL_ERROR', 'Something broke'),
    );
    const { result, calls } = await collectWith(ctx, transport);
    const expected = [5, 4, 3, 2, 1, ...numbers.slice(10).reverse()];
    expect(result.ticketCloseFailures).toHaveLength(20);
    expect(moves(calls).map(({ variables }) => variables['id'])).toEqual(
      expected.map((number) => `issue-${String(number)}`),
    );
    expect(closeCalls(calls)).toHaveLength(22);
  });

  it.each([
    [
      'its tracker changed',
      async (id: number) => {
        await ctx
          .db()
          .update(project)
          .set({ trackerChanges: sql`${project.trackerChanges} + 1` })
          .where(eq(project.id, id));
      },
    ],
    [
      'its key changed',
      async (id: number) => {
        await ctx
          .db()
          .update(project)
          .set({
            trackerTokenCiphertext: encryptSecret(
              Buffer.from(FAKE_SECRET_KEY, 'base64'),
              { kind: 'project-tracker', projectId: id },
              'lin_api_other',
            ),
            trackerTokenSetAt: new Date(T0),
          })
          .where(eq(project.id, id));
      },
    ],
    [
      'it was removed',
      async (id: number) => {
        await ctx.db().delete(project).where(eq(project.id, id));
      },
    ],
  ])('sends no move once %s', async (_name, change) => {
    await linearWith([merged(20, 'ENG-12')]);
    const [row] = await ctx.db().select({ id: project.id }).from(project);
    if (row === undefined) throw new Error('No project');
    const data = workspace([ticket(12, { state: 'In Review' })]);
    const transport = answering(fake(data), 'FactoryDeckCloseTickets', () =>
      change(row.id).then(() => undefined),
    );
    const { result, calls } = await collectWith(ctx, transport);
    expect(result.ticketCloseFailures).toEqual([]);
    expect(closeCalls(calls)).not.toContain('FactoryDeckIssueState');
    expect(stateOf(data, 'ENG-12')).toBe('In Review');
  });

  it('logs a database failure of the pass without failing the collection', async () => {
    await linearWith([merged(20, 'ENG-12')]);
    const data = workspace([ticket(12, { state: 'In Review' })]);
    let failNextSelect = false;
    const db = ctx.db();
    const flaky = new Proxy(db, {
      get(target, property, receiver) {
        if (property === 'select' && failNextSelect) {
          failNextSelect = false;
          return () => {
            throw new Error('Connection terminated\nat the socket');
          };
        }
        return Reflect.get(target, property, receiver) as unknown;
      },
    });
    const transport = answering(fake(data), 'FactoryDeckCloseTickets', () => {
      failNextSelect = true;
    });
    const result = await collect(flaky, {
      ...fakeCollectionInProcess(),
      linear: transport,
      now: () => new Date(T2),
    });
    expect(result.failures).toEqual([]);
    expect(result.projects).toBe(1);
    expect(result.ticketCloseFailures).toEqual([
      `Could not close the Linear tickets of ${await slugOf()}: Connection terminated`,
    ]);
    expect(stateOf(data, 'ENG-12')).toBe('In Review');
  });

  it('skips the flow label cleanup of the git host on a Linear project', async () => {
    const states = { ...STATUSES, review: 'Done' };
    await linearWith([merged(20, 'ENG-12')], { states });
    const data = workspace([
      ticket(12, { state: 'Done', completedAt: CLOSED_AT }),
    ]);
    const sent: string[][] = [];
    const issueCli = (): IssueCli => (args) => {
      sent.push(args);
      return Promise.resolve({ ok: true, value: null });
    };
    const result = await collect(ctx.db(), {
      ...fakeCollectionInProcess(),
      issueCli,
      linear: fake(data),
      now: () => new Date(T2),
    });
    expect(result.failures).toEqual([]);
    const [stored] = await storedTickets(ctx);
    expect(stored?.labels.map(({ name }) => name)).toEqual(['Done']);
    expect(sent).toEqual([]);
    expect(result.flowLabelFailures).toEqual([]);
  });
});
