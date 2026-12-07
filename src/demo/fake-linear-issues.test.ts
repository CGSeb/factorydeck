import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { T0, T1 } from '../test/git-host.ts';
import { ticket, workspace } from '../test/linear-collect.ts';
import type { LinearTransport } from '../trackers/linear.ts';
import {
  DEMO_LINEAR_KEY,
  FAKE_RATE_LIMITED,
  FAKE_UNREACHABLE,
  fakeLinear,
} from './fake-linear.ts';
import { fakeLinearFile } from './fake-linear-fetch.ts';

function ask(
  transport: LinearTransport,
  query: string,
  variables: Record<string, unknown> = {},
) {
  return transport({
    key: DEMO_LINEAR_KEY,
    query,
    variables,
    signal: new AbortController().signal,
  });
}

const DATA = workspace([
  ticket(1, {
    comments: [
      {
        id: 'c1',
        body: 'Which colour?',
        createdAt: T1,
        user: { name: 'Ada Lovelace', displayName: 'ada' },
      },
    ],
  }),
]);

describe('the fake Linear issues', () => {
  it('answers the comments of an issue, by id or identifier', async () => {
    const answer = await ask(
      fakeLinear(DATA),
      'query FactoryDeckIssueComments($id: String!) { issue(id: $id) { comments { nodes { id } } } }',
      { id: 'ENG-1' },
    );
    expect(answer.body).toEqual({
      data: {
        issue: {
          comments: {
            nodes: [
              {
                id: 'c1',
                body: 'Which colour?',
                createdAt: T1,
                user: { name: 'Ada Lovelace', displayName: 'ada' },
                url: 'https://linear.app/example/issue/ENG-1#comment-c1',
              },
            ],
            pageInfo: { hasNextPage: false, endCursor: '1' },
          },
        },
      },
    });
  });

  it('refuses a filter it does not know', async () => {
    const answer = await ask(fakeLinear(DATA), 'query FactoryDeckIssues {}', {
      filter: { priority: { eq: 1 } },
    });
    expect(answer).toMatchObject({
      status: 400,
      body: { errors: [{ message: 'Unknown filter priority' }] },
    });
  });

  it('fails every request as its data says', async () => {
    const query = 'query FactoryDeckIssues {}';
    expect(
      await ask(fakeLinear({ ...DATA, fail: FAKE_RATE_LIMITED }), query),
    ).toMatchObject({
      status: 400,
      body: { errors: [{ extensions: { code: 'RATELIMITED' } }] },
    });
    await expect(
      ask(fakeLinear({ ...DATA, fail: FAKE_UNREACHABLE }), query),
    ).rejects.toThrow('fetch failed');
    expect(
      await ask(fakeLinear({ ...DATA, fail: 'Boom' }), query),
    ).toMatchObject({ status: 200, body: { errors: [{ message: 'Boom' }] } });
  });

  it('logs each call, and reads its data from a file at each call', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'factorydeck-fake-linear-'));
    try {
      const file = join(folder, 'linear.json');
      const log = join(folder, 'calls.log');
      await writeFile(file, JSON.stringify({ ...DATA, log }));
      const transport = fakeLinearFile(file);
      const query = 'query FactoryDeckIssues {}';
      const titles = async () => {
        const answer = await ask(transport, query, { filter: {} });
        return JSON.stringify(answer.body).match(/Ticket \d+|Moved/g);
      };
      expect(await titles()).toEqual(['Ticket 1']);
      await writeFile(
        file,
        JSON.stringify({
          ...workspace([ticket(1, { title: 'Moved', updatedAt: T0 })]),
          log,
        }),
      );
      expect(await titles()).toEqual(['Moved']);
      const lines = (await readFile(log, 'utf8')).trim().split('\n');
      expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
        { operation: 'FactoryDeckIssues', variables: { filter: {} } },
        { operation: 'FactoryDeckIssues', variables: { filter: {} } },
      ]);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
