import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COMMENT_CREATE_MUTATION,
  ISSUE_STATE_MUTATION,
  TEAM_STATUSES_QUERY,
} from '../trackers/linear-issue-host.ts';
import type { LinearTransport } from '../trackers/linear.ts';
import { DEMO_LINEAR, type FakeLinearData, fakeLinear } from './fake-linear.ts';
import { fakeLinearFile } from './fake-linear-fetch.ts';

const NOW = new Date('2026-03-12T10:00:00.000Z');

function workspace(): FakeLinearData {
  return {
    ...DEMO_LINEAR,
    issues: [
      {
        id: 'issue-12',
        identifier: 'ENG-12',
        team: 'ENG',
        title: 'Export',
        state: 'Todo',
        createdAt: '2026-03-10T09:00:00.000Z',
        updatedAt: '2026-03-10T09:00:00.000Z',
      },
    ],
  };
}

function asker(transport: LinearTransport) {
  return async (query: string, variables: Record<string, unknown>) =>
    (
      await transport({
        key: DEMO_LINEAR.key,
        query,
        variables,
        signal: new AbortController().signal,
      })
    ).body;
}

describe('writes of the fake Linear', () => {
  it('adds a comment to the ticket and answers its url', async () => {
    const data = workspace();
    const ask = asker(fakeLinear(data, () => NOW));
    expect(
      await ask(COMMENT_CREATE_MUTATION, { issue: 'ENG-12', body: 'Blue.' }),
    ).toEqual({
      data: {
        commentCreate: {
          success: true,
          comment: {
            url: 'https://linear.app/example/issue/ENG-12#comment-posted-1',
          },
        },
      },
    });
    expect(data.issues?.[0]).toMatchObject({
      updatedAt: NOW.toISOString(),
      comments: [
        {
          id: 'posted-1',
          body: 'Blue.',
          createdAt: NOW.toISOString(),
          user: { name: 'Demo Manager', displayName: 'Demo Manager' },
        },
      ],
    });
  });

  it('lists the statuses of a team and moves a ticket to one of them', async () => {
    const data = workspace();
    const ask = asker(fakeLinear(data, () => NOW));
    expect(await ask(TEAM_STATUSES_QUERY, { team: 'OPS' })).toMatchObject({
      data: {
        teams: {
          nodes: [
            {
              states: {
                nodes: expect.arrayContaining([
                  { id: 'ops-todo', name: 'Todo' },
                ]) as unknown,
              },
            },
          ],
        },
      },
    });
    expect(
      await ask(ISSUE_STATE_MUTATION, { id: 'issue-12', state: 'eng-review' }),
    ).toEqual({ data: { issueUpdate: { success: true } } });
    expect(data.issues?.[0]).toMatchObject({
      state: 'In Review',
      history: [
        { createdAt: NOW.toISOString(), from: 'Todo', to: 'In Review' },
      ],
    });
  });

  it('refuses a ticket or a status it does not have, as Linear does', async () => {
    const ask = asker(fakeLinear(workspace(), () => NOW));
    const notFound = (what: string) => ({
      errors: [
        {
          message: `Entity not found: ${what}`,
          extensions: { code: 'INVALID_INPUT' },
        },
      ],
    });
    expect(
      await ask(COMMENT_CREATE_MUTATION, { issue: 'ENG-99', body: 'Blue.' }),
    ).toEqual(notFound('Issue'));
    expect(
      await ask(ISSUE_STATE_MUTATION, { id: 'ENG-12', state: 'ops-todo' }),
    ).toEqual(notFound('WorkflowState'));
  });

  it('keeps the writes in the file it reads', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'fake-linear-'));
    try {
      const path = join(folder, 'linear.json');
      await writeFile(path, JSON.stringify(workspace()));
      const ask = asker(fakeLinearFile(path));
      await ask(ISSUE_STATE_MUTATION, { id: 'ENG-12', state: 'eng-done' });
      const saved: unknown = JSON.parse(await readFile(path, 'utf8'));
      expect(saved).toMatchObject({ issues: [{ state: 'Done' }] });
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
