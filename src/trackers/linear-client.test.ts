import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  LINEAR_KEY_REFUSED,
  LINEAR_RATE_LIMIT_REACHED,
  LINEAR_READ_TIMEOUT_MS,
  LINEAR_REQUEST_LIMIT,
  LINEAR_TOO_MANY_REQUESTS,
  LinearFailure,
  linearClient,
  linearRefusedRequest,
} from './linear-client.ts';
import {
  LINEAR_UNREACHABLE,
  type LinearAnswer,
  type LinearTransport,
} from './linear.ts';

const QUERY = 'query FactoryDeckIssues { issues { nodes { id } } }';

function answering(answer: LinearAnswer): LinearTransport {
  return () => Promise.resolve(answer);
}

async function failureOf(transport: LinearTransport): Promise<unknown> {
  return linearClient({ transport, key: 'lin_key' })
    .ask(QUERY, {})
    .then(
      () => undefined,
      (error: unknown) => error,
    );
}

function errors(status: number, message: string, code: string) {
  return {
    status,
    headers: {},
    body: { errors: [{ message, extensions: { code } }] },
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('linearClient', () => {
  it('answers the data of a request sent with the key', async () => {
    const transport = vi.fn<LinearTransport>(() =>
      Promise.resolve({ status: 200, headers: {}, body: { data: { a: 1 } } }),
    );
    const client = linearClient({ transport, key: 'lin_key' });
    expect(await client.ask(QUERY, { first: 50 })).toEqual({ a: 1 });
    expect(transport).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'lin_key',
        query: QUERY,
        variables: { first: 50 },
      }),
    );
  });

  it.each([
    [
      'a refused key',
      errors(401, 'Authentication required', 'AUTHENTICATION_ERROR'),
      LINEAR_KEY_REFUSED,
    ],
    [
      'a rate limit',
      errors(400, 'Rate limit exceeded', 'RATELIMITED'),
      LINEAR_RATE_LIMIT_REACHED,
    ],
    [
      'any other GraphQL error',
      errors(200, 'Argument Validation Error.', 'INVALID_INPUT'),
      'Linear refused the request: Argument Validation Error.',
    ],
    [
      'an error without a message',
      { status: 200, headers: {}, body: { errors: [{}] } },
      'Linear refused the request: unknown error.',
    ],
    [
      'an answer without data',
      { status: 502, headers: {}, body: undefined },
      LINEAR_UNREACHABLE,
    ],
  ])('fails with its reason on %s', async (_case, answer, reason) => {
    const error = await failureOf(answering(answer));
    expect(error).toBeInstanceOf(LinearFailure);
    expect(error).toHaveProperty('message', reason);
  });

  it('fails when Linear cannot be reached', async () => {
    const error = await failureOf(() =>
      Promise.reject(new Error('fetch failed')),
    );
    expect(error).toHaveProperty('message', LINEAR_UNREACHABLE);
  });

  it('gives each request 30 seconds', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const pending = failureOf((request) => {
      ({ signal } = request);
      return new Promise<LinearAnswer>(() => undefined);
    });
    await vi.advanceTimersByTimeAsync(LINEAR_READ_TIMEOUT_MS - 1);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toHaveProperty('message', LINEAR_UNREACHABLE);
    expect(signal?.aborted).toBe(true);
  });

  it('sends at most 400 requests, then stops', async () => {
    const transport = vi.fn<LinearTransport>(() =>
      Promise.resolve({ status: 200, headers: {}, body: { data: {} } }),
    );
    const client = linearClient({ transport, key: 'lin_key' });
    for (let sent = 0; sent < LINEAR_REQUEST_LIMIT; sent += 1) {
      await client.ask(QUERY, {});
    }
    await expect(client.ask(QUERY, {})).rejects.toThrow(
      LINEAR_TOO_MANY_REQUESTS,
    );
    expect(transport).toHaveBeenCalledTimes(LINEAR_REQUEST_LIMIT);
    expect(LINEAR_TOO_MANY_REQUESTS).toBe(
      'Linear has more tickets than one collection reads (400 requests); add a Linear project or label filter.',
    );
  });
});

describe('linearRefusedRequest', () => {
  it('ends the message with one full stop', () => {
    expect(linearRefusedRequest('Argument not valid..')).toBe(
      'Linear refused the request: Argument not valid.',
    );
  });

  it('keeps a long run of dots that a character ends', () => {
    const message = `${'.'.repeat(10_000)}x`;
    expect(linearRefusedRequest(message)).toBe(
      `Linear refused the request: ${message}.`,
    );
  });
});
