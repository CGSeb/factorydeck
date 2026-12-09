import { describe, expect, it } from 'vitest';
import type { JiraClock } from './jira.ts';
import {
  COMMENTS,
  CREDENTIALS,
  type Reply,
  SITE,
  comment,
  doc,
  host,
  ok,
  page,
} from '../test/jira-ticket-host.ts';

describe('the comments of a Jira ticket', () => {
  it('reads every page, oldest first, with the url, author, UTC time and text', async () => {
    const first = Array.from({ length: 100 }, (_, index) =>
      comment(String(1000 + index)),
    );
    const { calls, host: jira } = host([
      page(first, 0, 102),
      page([comment('2000'), comment('2001')], 100, 102),
    ]);
    const read = await jira.comments();
    expect(
      calls.map(({ method, path, query }) => [method, path, query]),
    ).toEqual([
      [
        'GET',
        COMMENTS,
        { orderBy: 'created', startAt: '0', maxResults: '100' },
      ],
      [
        'GET',
        COMMENTS,
        { orderBy: 'created', startAt: '100', maxResults: '100' },
      ],
    ]);
    expect(calls[0]).toMatchObject(CREDENTIALS);
    if (!read.ok) throw new Error(read.error);
    expect(read.value).toHaveLength(102);
    expect(read.value[0]).toEqual({
      url: `${SITE}/browse/ABC-45?focusedCommentId=1000`,
      author: 'Ana',
      createdAt: '2026-11-30T08:15:00.000Z',
      body: 'Comment 1000',
    });
    expect(read.value.at(-1)?.url).toBe(
      `${SITE}/browse/ABC-45?focusedCommentId=2001`,
    );
  });

  it('stops on an empty page even when the total says more', async () => {
    const { calls, host: jira } = host([
      page([comment('1')], 0, 5),
      page([], 1, 5),
    ]);
    expect(await jira.comments()).toMatchObject({ ok: true, value: [{}] });
    expect(calls).toHaveLength(2);
  });

  it('gives no author for an app, a missing author or an empty name, and the customer name', async () => {
    const { host: jira } = host([
      page(
        [
          comment('1', {
            author: { displayName: 'Robot', accountType: 'app' },
          }),
          comment('2', { author: undefined }),
          comment('3', {
            author: { displayName: '', accountType: 'atlassian' },
          }),
          comment('4', {
            author: { displayName: 'Client', accountType: 'customer' },
          }),
        ],
        0,
        4,
      ),
    ]);
    const read = await jira.comments();
    expect(read.ok && read.value.map(({ author }) => author)).toEqual([
      null,
      null,
      null,
      'Client',
    ]);
  });

  it('skips restricted, internal, unreadable and badly numbered comments', async () => {
    const { host: jira } = host([
      page(
        [
          comment('1', { visibility: { type: 'role', value: 'Developers' } }),
          comment('2', { jsdPublic: false }),
          comment('3', { jsdPublic: true, visibility: null }),
          comment('c-4'),
          comment('5', { created: 'yesterday' }),
          comment('6', { id: 6 }),
          'not a comment',
        ],
        0,
        7,
      ),
    ]);
    const read = await jira.comments();
    expect(read.ok && read.value.map(({ url }) => url)).toEqual([
      `${SITE}/browse/ABC-45?focusedCommentId=3`,
    ]);
  });

  it('cuts a long body at 65,536 characters', async () => {
    const { host: jira } = host([
      page([comment('1', { body: doc('x'.repeat(70_000)) })], 0, 1),
    ]);
    const read = await jira.comments();
    expect(read.ok && read.value[0]?.body.length).toBe(65_536);
  });

  it('treats a page without a comment list or a whole total as unreadable', async () => {
    for (const body of [
      { total: 1, comments: 'none' },
      { total: -1, comments: [] },
      { total: 1.5, comments: [] },
      { comments: [] },
      ['not', 'an', 'object'],
    ]) {
      const { host: jira } = host([ok(body)]);
      expect(await jira.comments()).toEqual({
        ok: false,
        error: 'Jira did not answer.',
      });
    }
    const { host: jira } = host([{ status: 200, headers: {}, body: '<html>' }]);
    expect(await jira.comments()).toEqual({
      ok: false,
      error: 'Jira did not answer.',
    });
  });

  it('shares one 30-second limit across every page', async () => {
    const limits: number[] = [];
    let elapse: () => void = () => undefined;
    const clock: JiraClock = (ms) => {
      limits.push(ms);
      return {
        elapsed: new Promise((resolve) => {
          elapse = resolve;
        }),
        clear: () => undefined,
      };
    };
    const { calls, host: jira } = host(
      [page([comment('1')], 0, 3), page([comment('2')], 1, 3), 'hang'],
      clock,
    );
    const read = jira.comments();
    await expect.poll(() => calls.length).toBe(3);
    elapse();
    expect(await read).toEqual({ ok: false, error: 'Jira did not answer.' });
    expect(limits).toEqual([30_000]);
  });
});

describe('refusals of a Jira ticket request', () => {
  const refusals: [Reply, string][] = [
    [ok({}, 401), "Jira refused the project's email and API token."],
    [ok({}, 403), "The project's Jira account cannot write to ABC's tickets."],
    [ok({}, 404), 'Jira has no ticket ABC-45.'],
    [ok({}, 429), "Jira's rate limit is reached; try again in a few minutes."],
    [ok({}, 302), 'Jira did not answer.'],
    [ok({}, 500), 'Jira did not answer.'],
    [ok({}, 503), 'Jira did not answer.'],
    [new TypeError('fetch failed'), 'Jira did not answer.'],
    [
      ok({ errorMessages: ['Comment limit reached.'], errors: {} }, 413),
      'Jira refused the request: Comment limit reached.',
    ],
    [
      ok({ errorMessages: [], errors: { comment: 'Body is required' } }, 400),
      'Jira refused the request: Body is required.',
    ],
    [
      ok({ errorMessages: [], errors: {} }, 409),
      'Jira refused the request: HTTP 409.',
    ],
    [
      { status: 422, headers: {}, body: 'nope' },
      'Jira refused the request: HTTP 422.',
    ],
  ];

  it('gives each refusal its message on every request', async () => {
    for (const [reply, message] of refusals) {
      const failed = { ok: false, error: message };
      expect(await host([reply]).host.comments()).toEqual(failed);
      expect(await host([reply]).host.post('Blue.')).toEqual(failed);
      expect(
        await host([reply]).host.moveLabels('Needs spec', 'Ready'),
      ).toEqual(failed);
      const status = ok({
        issues: [{ key: 'ABC-45', fields: { status: { name: 'Needs spec' } } }],
      });
      expect(
        await host([status, reply]).host.moveLabels('Needs spec', 'Ready'),
      ).toEqual(failed);
      const transitions = ok({
        transitions: [{ id: '31', name: 'Go', to: { name: 'Ready' } }],
      });
      expect(
        await host([status, transitions, reply]).host.moveLabels(
          'Needs spec',
          'Ready',
        ),
      ).toEqual(failed);
    }
  });
});
