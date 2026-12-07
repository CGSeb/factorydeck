import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEMO_LINEAR,
  DEMO_LINEAR_KEY,
  FakeLinearSchema,
  fakeLinear,
} from '../demo/fake-linear.ts';
import {
  CHECK_QUERY,
  LINEAR_TIMEOUT_MS,
  type LinearAnswer,
  type LinearTransport,
  checkLinearKey,
  fetchLinear,
} from './linear.ts';

const BAD_TOKEN = {
  status: 'refused',
  error: 'BAD_TOKEN',
  message: 'Linear refused this API key.',
};
const RATE_LIMITED = {
  status: 'refused',
  error: 'RATE_LIMITED',
  message: "Linear's rate limit is reached; try again in a few minutes.",
};
const UNREACHABLE = {
  status: 'unreachable',
  error: 'TRACKER_UNREACHABLE',
  message: 'Linear did not answer.',
};

function answering(answer: LinearAnswer): LinearTransport {
  return () => Promise.resolve(answer);
}

function coded(status: number, code: string): LinearAnswer {
  return {
    status,
    headers: {},
    body: { errors: [{ message: 'refused', extensions: { code } }] },
  };
}

function data(value: unknown): LinearAnswer {
  return { status: 200, headers: {}, body: { data: value } };
}

const WORKSPACE = {
  viewer: { id: 'u1' },
  organization: { urlKey: 'acme' },
  teams: { nodes: [{ key: 'ENG' }] },
};

afterEach(() => {
  vi.useRealTimers();
});

describe('checkLinearKey', () => {
  it("passes with the workspace's urlKey when the team exists", async () => {
    expect(
      await checkLinearKey(answering(data(WORKSPACE)), 'k', 'ENG'),
    ).toEqual({ status: 'ok', urlKey: 'acme' });
  });

  it('sends one request with the key, the check query and the team', async () => {
    const transport = vi.fn<LinearTransport>(answering(data(WORKSPACE)));
    await checkLinearKey(transport, 'lin_key', 'ENG');
    expect(transport).toHaveBeenCalledTimes(1);
    expect(transport.mock.calls[0]?.[0]).toMatchObject({
      key: 'lin_key',
      query: CHECK_QUERY,
      variables: { team: 'ENG' },
    });
    expect(CHECK_QUERY).toMatch(
      /viewer[\s\S]*organization[\s\S]*urlKey[\s\S]*teams/,
    );
  });

  it('refuses a team the key cannot read', async () => {
    const empty = { ...WORKSPACE, teams: { nodes: [] } };
    expect(await checkLinearKey(answering(data(empty)), 'k', 'OPS')).toEqual({
      status: 'refused',
      error: 'NO_TEAM',
      message: 'Linear has no team OPS that this key can read.',
    });
    expect(
      await checkLinearKey(answering(data(WORKSPACE)), 'k', 'OPS'),
    ).toMatchObject({ error: 'NO_TEAM' });
  });

  it('answers BAD_TOKEN for HTTP 401 or an AUTHENTICATION_ERROR code', async () => {
    for (const answer of [
      { status: 401, headers: {}, body: undefined },
      coded(400, 'AUTHENTICATION_ERROR'),
      coded(200, 'AUTHENTICATION_ERROR'),
    ]) {
      expect(await checkLinearKey(answering(answer), 'k', 'ENG')).toEqual(
        BAD_TOKEN,
      );
    }
  });

  it('answers RATE_LIMITED for HTTP 429 or a RATELIMITED code', async () => {
    for (const answer of [
      { status: 429, headers: { 'retry-after': '60' }, body: undefined },
      coded(400, 'RATELIMITED'),
    ]) {
      expect(await checkLinearKey(answering(answer), 'k', 'ENG')).toEqual(
        RATE_LIMITED,
      );
    }
  });

  it('answers TRACKER_UNREACHABLE for a network error or any other answer', async () => {
    const others: LinearAnswer[] = [
      { status: 500, headers: {}, body: undefined },
      { status: 200, headers: {}, body: undefined },
      { status: 200, headers: {}, body: [] },
      coded(400, 'GRAPHQL_VALIDATION_FAILED'),
      data(null),
      data({ ...WORKSPACE, viewer: null }),
      data({ ...WORKSPACE, organization: { urlKey: '' } }),
      data({ ...WORKSPACE, organization: null }),
      data({ ...WORKSPACE, teams: null }),
      { status: 302, headers: { location: 'x' }, body: data(WORKSPACE).body },
    ];
    for (const answer of others) {
      expect(await checkLinearKey(answering(answer), 'k', 'ENG')).toEqual(
        UNREACHABLE,
      );
    }
    expect(
      await checkLinearKey(
        () => Promise.reject(new Error('ECONNRESET')),
        'k',
        'ENG',
      ),
    ).toEqual(UNREACHABLE);
  });

  it('gives up after 10 seconds without an answer, and aborts the request', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const check = checkLinearKey(
      (request) => {
        signal = request.signal;
        return new Promise<never>(() => undefined);
      },
      'k',
      'ENG',
    );
    let settled = false;
    void check.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(LINEAR_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await check).toEqual(UNREACHABLE);
    expect(signal?.aborted).toBe(true);
    expect(LINEAR_TIMEOUT_MS).toBe(10_000);
  });

  it('keeps an answer that comes before the limit', async () => {
    vi.useFakeTimers();
    let answer: (value: LinearAnswer) => void = () => undefined;
    const check = checkLinearKey(
      () =>
        new Promise<LinearAnswer>((resolve) => {
          answer = resolve;
        }),
      'k',
      'ENG',
    );
    await vi.advanceTimersByTimeAsync(LINEAR_TIMEOUT_MS - 1);
    answer(data(WORKSPACE));
    expect(await check).toEqual({ status: 'ok', urlKey: 'acme' });
  });
});

describe('fetchLinear', () => {
  it('posts the query with the key as Authorization and answers the status, headers and JSON body', async () => {
    const received: { authorization: string | undefined; body: string }[] = [];
    const server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk: Buffer) => {
        body += chunk.toString('utf8');
      });
      request.on('end', () => {
        received.push({ authorization: request.headers.authorization, body });
        const status = received.length === 1 ? 200 : 429;
        response.writeHead(status, { 'x-ratelimit-remaining': '0' });
        response.end(status === 200 ? '{"data":{"ok":true}}' : 'Too many');
      });
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address() as AddressInfo;
    const transport = fetchLinear(`http://127.0.0.1:${String(port)}/graphql`);
    try {
      const request = {
        key: 'lin_key',
        query: 'query Q { viewer { id } }',
        variables: { team: 'ENG' },
        signal: new AbortController().signal,
      };
      expect(await transport(request)).toMatchObject({
        status: 200,
        headers: { 'x-ratelimit-remaining': '0' },
        body: { data: { ok: true } },
      });
      expect(await transport(request)).toMatchObject({
        status: 429,
        body: undefined,
      });
      expect(received[0]).toEqual({
        authorization: 'lin_key',
        body: JSON.stringify({
          query: 'query Q { viewer { id } }',
          variables: { team: 'ENG' },
        }),
      });
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

describe('fakeLinear', () => {
  const fake = fakeLinear(DEMO_LINEAR);

  it('accepts only the demo key, in the workspace example with the teams ENG and OPS', async () => {
    expect(await checkLinearKey(fake, DEMO_LINEAR_KEY, 'ENG')).toEqual({
      status: 'ok',
      urlKey: 'example',
    });
    expect(await checkLinearKey(fake, DEMO_LINEAR_KEY, 'OPS')).toEqual({
      status: 'ok',
      urlKey: 'example',
    });
    expect(await checkLinearKey(fake, DEMO_LINEAR_KEY, 'QA')).toMatchObject({
      error: 'NO_TEAM',
    });
    expect(await checkLinearKey(fake, 'lin_api_other', 'ENG')).toEqual(
      BAD_TOKEN,
    );
  });

  it('gives each team its workflow states, and its data follows its schema', () => {
    expect(FakeLinearSchema.parse(DEMO_LINEAR)).toEqual(DEMO_LINEAR);
    expect(DEMO_LINEAR.teams.map(({ key }) => key)).toEqual(['ENG', 'OPS']);
    for (const team of DEMO_LINEAR.teams) {
      expect(team.states.map(({ type }) => type)).toEqual(
        expect.arrayContaining([
          'backlog',
          'unstarted',
          'started',
          'completed',
          'canceled',
        ]),
      );
    }
  });

  it('refuses a query it does not serve', async () => {
    expect(
      await fake({
        key: DEMO_LINEAR_KEY,
        query: 'query Other { issues { nodes { id } } }',
        variables: {},
        signal: new AbortController().signal,
      }),
    ).toMatchObject({ status: 400 });
  });
});
