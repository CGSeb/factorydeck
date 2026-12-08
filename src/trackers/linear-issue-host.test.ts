import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_COMMENT_BODY } from '../git-host/issue-host.ts';
import {
  LINEAR_TICKET_TIMEOUT_MS,
  linearIssueHost,
} from './linear-issue-host.ts';
import type { LinearAnswer, LinearRequest, LinearTransport } from './linear.ts';

afterEach(() => {
  vi.useRealTimers();
});

function data(value: unknown): LinearAnswer {
  return { status: 200, headers: {}, body: { data: value } };
}

function errors(status: number, message: string, code?: string): LinearAnswer {
  return {
    status,
    headers: {},
    body: {
      errors: [
        { message, ...(code === undefined ? {} : { extensions: { code } }) },
      ],
    },
  };
}

function host(transport: LinearTransport) {
  return linearIssueHost({
    transport,
    key: 'lin_key',
    team: 'ENG',
    reference: 'ENG-123',
  });
}

function commentsPage(nodes: unknown[], next: string | null): LinearAnswer {
  return data({
    issue: {
      comments: {
        nodes,
        pageInfo: { hasNextPage: next !== null, endCursor: next },
      },
    },
  });
}

function node(id: string, createdAt: string, user: unknown, body = id) {
  return {
    url: `https://linear.app/example/issue/ENG-123#comment-${id}`,
    body,
    createdAt,
    user,
  };
}

describe('comments of a Linear ticket', () => {
  it('reads every page, replies included, oldest first, with no author for a comment without a user', async () => {
    const sent: LinearRequest[] = [];
    const transport = vi.fn<LinearTransport>((request) => {
      sent.push(request);
      return Promise.resolve(
        request.variables['after'] === null
          ? commentsPage(
              [
                node('reply', '2026-03-12T10:00:00.000Z', {
                  displayName: 'ada',
                }),
                node('asked', '2026-03-12T09:00:00.000Z', null),
              ],
              'cursor-1',
            )
          : commentsPage(
              [
                node(
                  'long',
                  '2026-03-12T11:00:00.000Z',
                  { displayName: 'bob' },
                  'x'.repeat(MAX_COMMENT_BODY + 5),
                ),
              ],
              null,
            ),
      );
    });
    const read = await host(transport).comments();
    expect(read).toEqual({
      ok: true,
      value: [
        {
          url: 'https://linear.app/example/issue/ENG-123#comment-asked',
          author: null,
          createdAt: '2026-03-12T09:00:00.000Z',
          body: 'asked',
        },
        {
          url: 'https://linear.app/example/issue/ENG-123#comment-reply',
          author: 'ada',
          createdAt: '2026-03-12T10:00:00.000Z',
          body: 'reply',
        },
        {
          url: 'https://linear.app/example/issue/ENG-123#comment-long',
          author: 'bob',
          createdAt: '2026-03-12T11:00:00.000Z',
          body: 'x'.repeat(MAX_COMMENT_BODY),
        },
      ],
    });
    expect(sent.map((request) => request.variables)).toEqual([
      { id: 'ENG-123', first: 50, after: null },
      { id: 'ENG-123', first: 50, after: 'cursor-1' },
    ]);
    expect(sent[0]?.key).toBe('lin_key');
  });

  it('answers that Linear has no such ticket', async () => {
    expect(
      await host(() => Promise.resolve(data({ issue: null }))).comments(),
    ).toEqual({ ok: false, error: 'Linear has no ticket ENG-123.' });
    expect(
      await host(() =>
        Promise.resolve(
          errors(200, 'Entity not found: Issue', 'INVALID_INPUT'),
        ),
      ).comments(),
    ).toEqual({ ok: false, error: 'Linear has no ticket ENG-123.' });
  });

  it('shares one time limit across every page', async () => {
    vi.useFakeTimers();
    let firstPage: ((answer: LinearAnswer) => void) | undefined;
    const transport = vi.fn<LinearTransport>(
      (request) =>
        new Promise((resolve) => {
          if (request.variables['after'] === null) firstPage = resolve;
        }),
    );
    const read = host(transport).comments();
    await vi.advanceTimersByTimeAsync(LINEAR_TICKET_TIMEOUT_MS - 1_000);
    firstPage?.(commentsPage([], 'cursor-1'));
    await vi.waitFor(() => {
      expect(transport).toHaveBeenCalledTimes(2);
    });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await read).toEqual({ ok: false, error: 'Linear did not answer.' });
  });
});

describe('refusals', () => {
  it.each<[string, LinearAnswer | Error, string]>([
    [
      'HTTP 401',
      errors(401, 'Authentication required'),
      "Linear refused the project's API key.",
    ],
    [
      'AUTHENTICATION_ERROR',
      errors(400, 'Bad key', 'AUTHENTICATION_ERROR'),
      "Linear refused the project's API key.",
    ],
    [
      'FORBIDDEN on a write',
      errors(400, 'Forbidden', 'FORBIDDEN'),
      "The project's Linear API key cannot write to ENG's tickets.",
    ],
    [
      'a ticket that no longer exists',
      errors(200, 'Entity not found: Issue', 'INVALID_INPUT'),
      'Linear has no ticket ENG-123.',
    ],
    [
      'HTTP 429',
      errors(429, 'Too many requests'),
      "Linear's rate limit is reached; try again in a few minutes.",
    ],
    [
      'RATELIMITED',
      errors(400, 'Rate limit exceeded', 'RATELIMITED'),
      "Linear's rate limit is reached; try again in a few minutes.",
    ],
    ['a network error', new Error('fetch failed'), 'Linear did not answer.'],
    [
      'an answer that cannot be read',
      { status: 200, headers: {}, body: undefined },
      'Linear did not answer.',
    ],
    [
      'another GraphQL error',
      errors(400, 'Body is too long', 'INVALID_INPUT'),
      'Body is too long',
    ],
  ])('answers %s with its message', async (_case, answer, message) => {
    const transport: LinearTransport = () =>
      answer instanceof Error
        ? Promise.reject(answer)
        : Promise.resolve(answer);
    expect(await host(transport).post('Blue.')).toEqual({
      ok: false,
      error: message,
    });
  });

  it('gives the first error message of a read refused as FORBIDDEN', async () => {
    const transport: LinearTransport = () =>
      Promise.resolve(errors(400, 'Not allowed', 'FORBIDDEN'));
    expect(await host(transport).comments()).toEqual({
      ok: false,
      error: 'Not allowed',
    });
  });

  it('stops a write that gets no answer after its time limit', async () => {
    vi.useFakeTimers();
    const post = host(() => new Promise(() => undefined)).post('Blue.');
    await vi.advanceTimersByTimeAsync(LINEAR_TICKET_TIMEOUT_MS);
    expect(await post).toEqual({ ok: false, error: 'Linear did not answer.' });
  });
});

describe('writes on a Linear ticket', () => {
  it('posts a Markdown comment and answers its url', async () => {
    const transport = vi.fn<LinearTransport>(() =>
      Promise.resolve(
        data({
          commentCreate: {
            success: true,
            comment: { url: 'https://linear.app/example/issue/ENG-123#c-9' },
          },
        }),
      ),
    );
    expect(await host(transport).post('**Blue.**')).toEqual({
      ok: true,
      value: 'https://linear.app/example/issue/ENG-123#c-9',
    });
    expect(transport.mock.calls[0]?.[0]).toMatchObject({
      query: expect.stringContaining('commentCreate') as unknown,
      variables: { issue: 'ENG-123', body: '**Blue.**' },
    });
  });

  it('answers no answer for a comment without a url', async () => {
    const transport: LinearTransport = () =>
      Promise.resolve(data({ commentCreate: { success: false } }));
    expect(await host(transport).post('Blue.')).toEqual({
      ok: false,
      error: 'Linear did not answer.',
    });
  });

  function statuses(names: string[]): LinearAnswer {
    return data({
      teams: {
        nodes: [
          {
            states: {
              nodes: names.map((name) => ({ id: `id-${name}`, name })),
            },
          },
        ],
      },
    });
  }

  it('moves the ticket to the status of that exact name, without reading the old one', async () => {
    const sent: LinearRequest[] = [];
    const transport: LinearTransport = (request) => {
      sent.push(request);
      return Promise.resolve(
        request.variables['team'] === undefined
          ? data({ issueUpdate: { success: true } })
          : statuses(['ready', 'Ready', 'Needs spec']),
      );
    };
    expect(await host(transport).moveLabels('Anything', 'Ready')).toEqual({
      ok: true,
      value: null,
    });
    expect(sent.map((request) => request.variables)).toEqual([
      { team: 'ENG' },
      { id: 'ENG-123', state: 'id-Ready' },
    ]);
  });

  it('fails a move to a status the team does not have', async () => {
    const transport = vi.fn<LinearTransport>(() =>
      Promise.resolve(statuses(['ready'])),
    );
    expect(await host(transport).moveLabels('Needs spec', 'Ready')).toEqual({
      ok: false,
      error: 'Linear team ENG has no status Ready.',
    });
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('fails a move when the team no longer exists', async () => {
    const transport: LinearTransport = () =>
      Promise.resolve(data({ teams: { nodes: [] } }));
    expect(await host(transport).moveLabels('Needs spec', 'Ready')).toEqual({
      ok: false,
      error: 'The Linear team ENG no longer exists.',
    });
  });

  it('refuses a move the key cannot write', async () => {
    const transport: LinearTransport = (request) =>
      Promise.resolve(
        request.variables['team'] === undefined
          ? errors(400, 'Forbidden', 'FORBIDDEN')
          : statuses(['Ready']),
      );
    expect(await host(transport).moveLabels('Needs spec', 'Ready')).toEqual({
      ok: false,
      error: "The project's Linear API key cannot write to ENG's tickets.",
    });
  });
});
