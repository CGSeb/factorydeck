import { describe, expect, it } from 'vitest';
import { fakeLinear } from '../demo/fake-linear.ts';
import { T0, T1, T2, addProject, ghIssue } from '../test/git-host.ts';
import {
  STATUSES,
  collectLinear,
  collectWith,
  linearFactory,
  linearProject,
  storedTickets,
  ticket,
  workspace,
} from '../test/linear-collect.ts';
import { githubData, outcomeContext } from '../test/outcome.ts';
import { issueDetail, lookupOutcomes } from './query.ts';

const ctx = outcomeContext();

const T3 = '2026-03-08T10:00:00Z';

describe('a Linear label named like a mapped status', () => {
  const stageOf = async (root: string, ref: string) =>
    (await issueDetail(ctx.db(), root, ref))?.outcome.stage;
  const kindOn = async (root: string, reference: string) =>
    (await lookupOutcomes(ctx.db(), [{ project: root, reference }]))({
      project: root,
      reference,
    }).kind;

  it('is dropped and listed for each of the five mapped statuses, on a ticket in an unmapped status', async () => {
    const root = await linearProject(ctx);
    const names = Object.values(STATUSES);
    await collectLinear(
      ctx,
      workspace(
        names.map((name, index) =>
          ticket(index + 1, { state: 'Backlog', labels: ['factory', name] }),
        ),
      ),
    );
    const stored = await storedTickets(ctx);
    expect(
      stored.map(({ labels, ignoredLabels }) => ({ labels, ignoredLabels })),
    ).toEqual(
      names.map((name) => ({
        labels: [{ name: 'factory', color: '#5e6ad2' }],
        ignoredLabels: [name],
      })),
    );
    expect(stored.map(({ ready, needsSpec }) => [ready, needsSpec])).toEqual(
      names.map(() => [[], []]),
    );
    for (const { ref } of stored) expect(await stageOf(root, ref)).toBe('open');
  });

  it('is compared trimmed and in lower case, listed as Linear spells it, once per spelling', async () => {
    const root = await linearProject(ctx);
    await collectLinear(
      ctx,
      workspace([
        ticket(1, {
          state: 'Backlog',
          labels: [
            'ready for agent',
            ' Ready for agent',
            'Ready for agent ',
            'ready for agent',
            'Ready for agents',
          ],
        }),
      ]),
    );
    const [stored] = await storedTickets(ctx);
    expect(stored?.labels).toEqual([
      { name: 'Ready for agents', color: '#bec2c8' },
    ]);
    expect(stored?.ignoredLabels).toEqual([
      'ready for agent',
      ' Ready for agent',
      'Ready for agent ',
    ]);
    expect(await stageOf(root, 'ENG-1')).toBe('open');
  });

  it('leaves one label with the colour of the mapped status the ticket is in, with or without a colour', async () => {
    const root = await linearProject(ctx);
    const linear = fakeLinear({
      ...workspace([
        ticket(1, { state: 'Ready for agent', labels: ['Ready for agent'] }),
        ticket(2, { state: 'In Progress', labels: ['in progress'] }),
      ]),
      labels: [
        { name: 'Ready for agent', team: null, color: '#ff0000' },
        { name: 'in progress', team: null, color: '#00ff00' },
      ],
    });
    const { result } = await collectWith(ctx, async (request) => {
      const answer = await linear(request);
      const body = JSON.stringify(answer.body).replaceAll(
        '"color":"#95a2b3"',
        '"color":null',
      );
      return { ...answer, body: JSON.parse(body) as unknown };
    });
    expect(result.failures).toEqual([]);
    const [ready, working] = await storedTickets(ctx);
    expect(ready).toMatchObject({
      labels: [{ name: 'Ready for agent', color: '#4ea7fc' }],
      ignoredLabels: ['Ready for agent'],
    });
    expect(working).toMatchObject({
      labels: [{ name: 'In Progress', color: null }],
      ignoredLabels: ['in progress'],
    });
    expect(await stageOf(root, 'ENG-1')).toBe('ready');
    expect(await stageOf(root, 'ENG-2')).toBe('working');
  });

  it('keeps the other labels with their colour, the spec and bug labels included', async () => {
    const root = await linearProject(ctx, { bug: 'bug' });
    await collectLinear(
      ctx,
      workspace([
        ticket(1, { state: 'Todo', labels: ['spec', 'bug', 'Todo', 'Done'] }),
      ]),
    );
    const [stored] = await storedTickets(ctx);
    expect(stored).toMatchObject({
      labels: [
        { name: 'spec', color: '#26b5ce' },
        { name: 'bug', color: '#bec2c8' },
        { name: 'Todo', color: '#bec2c8' },
        { name: 'Done', color: '#bec2c8' },
      ],
      ignoredLabels: [],
    });
    expect(await kindOn(root, 'ENG-1')).toBe('bug');
    expect(await stageOf(root, 'ENG-1')).toBe('open');
  });

  it('drops a label equal to a mapped status even when it is also the spec label', async () => {
    const root = await linearProject(ctx, {
      states: { ...STATUSES, needs_spec: 'spec' },
    });
    const data = workspace([
      ticket(1, { state: 'Todo', labels: ['spec'] }),
      ticket(2, { state: 'spec', labels: ['spec'] }),
    ]);
    await collectLinear(ctx, {
      ...data,
      teams: data.teams.map((team) => ({
        ...team,
        states: [
          ...team.states,
          { id: `${team.id}-spec`, name: 'spec', type: 'backlog' },
        ],
      })),
    });
    const [unmapped, mapped] = await storedTickets(ctx);
    expect(unmapped).toMatchObject({ labels: [], ignoredLabels: ['spec'] });
    expect(mapped).toMatchObject({
      labels: [{ name: 'spec', color: '#95a2b3' }],
      ignoredLabels: ['spec'],
    });
    expect(await stageOf(root, 'ENG-1')).toBe('open');
  });

  it('drops a label equal to a mapped status even when it is also the bug label', async () => {
    const root = await linearProject(ctx, { bug: 'blocked' });
    await collectLinear(
      ctx,
      workspace([
        ticket(1, { state: 'Backlog', labels: ['spec', 'Blocked'] }),
        ticket(2, { state: 'Blocked', labels: ['Blocked'] }),
      ]),
    );
    const [unmapped, mapped] = await storedTickets(ctx);
    expect(unmapped).toMatchObject({
      labels: [{ name: 'spec', color: '#26b5ce' }],
      ignoredLabels: ['Blocked'],
    });
    expect(mapped).toMatchObject({
      labels: [{ name: 'Blocked', color: '#95a2b3' }],
      ignoredLabels: ['Blocked'],
    });
    expect(await kindOn(root, 'ENG-1')).toBe('feature');
    expect(await stageOf(root, 'ENG-1')).toBe('open');
    expect(await stageOf(root, 'ENG-2')).toBe('blocked');
  });

  it('replaces the ignored labels on each read, and empties them once the label is gone', async () => {
    await linearProject(ctx);
    await collectLinear(
      ctx,
      workspace([
        ticket(1, { state: 'Backlog', labels: ['Blocked'], updatedAt: T0 }),
      ]),
      T1,
    );
    expect((await storedTickets(ctx))[0]?.ignoredLabels).toEqual(['Blocked']);
    await collectLinear(
      ctx,
      workspace([
        ticket(1, { state: 'Backlog', labels: ['In Review'], updatedAt: T2 }),
      ]),
      T2,
    );
    expect((await storedTickets(ctx))[0]?.ignoredLabels).toEqual(['In Review']);
    await collectLinear(
      ctx,
      workspace([ticket(1, { state: 'Backlog', labels: [], updatedAt: T3 })]),
      T3,
    );
    expect((await storedTickets(ctx))[0]?.ignoredLabels).toEqual([]);
  });

  it('still filters in Linear on a project label named like a mapped status, and keeps the ticket on the re-read', async () => {
    await linearProject(
      ctx,
      { label: 'Ready for agent' },
      { label: 'Ready for agent' },
    );
    const data = workspace([
      ticket(1, { state: 'Backlog', labels: ['Ready for agent'] }),
      ticket(2, { state: 'Backlog' }),
    ]);
    await collectLinear(ctx, data, T1);
    expect(await storedTickets(ctx)).toMatchObject([
      { ref: 'ENG-1', labels: [], ignoredLabels: ['Ready for agent'] },
    ]);
    await collectLinear(ctx, data, T3);
    expect((await storedTickets(ctx)).map(({ ref }) => ref)).toEqual(['ENG-1']);
  });

  it('gives a git host issue no ignored labels', async () => {
    await addProject(ctx.db(), ctx.work(), 'app', {
      ...githubData([ghIssue(7, T1)], []),
      remoteFactory: linearFactory(),
    });
    await collectLinear(ctx, workspace());
    expect((await storedTickets(ctx))[0]?.ignoredLabels).toEqual([]);
  });
});
