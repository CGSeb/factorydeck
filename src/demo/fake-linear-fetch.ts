import { readFile, writeFile } from 'node:fs/promises';
import { LINEAR_URL, type LinearTransport } from '../trackers/linear.ts';
import { FakeLinearSchema, fakeLinear } from './fake-linear.ts';

export const FAKE_LINEAR_FILE = 'FACTORYDECK_FAKE_LINEAR';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function urlOf(input: Parameters<typeof fetch>[0]): string {
  if (input instanceof Request) return input.url;
  return input instanceof URL ? input.href : input;
}

export function withFakeLinear(
  realFetch: typeof fetch,
  transport: LinearTransport,
): typeof fetch {
  return async (input, init) => {
    if (urlOf(input) !== LINEAR_URL) return realFetch(input, init);
    const sent: unknown =
      typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const request = isRecord(sent) ? sent : {};
    const answer = await transport({
      key: new Headers(init?.headers).get('authorization') ?? '',
      query: typeof request['query'] === 'string' ? request['query'] : '',
      variables: isRecord(request['variables']) ? request['variables'] : {},
      signal: init?.signal ?? new AbortController().signal,
    });
    return new Response(JSON.stringify(answer.body), {
      status: answer.status,
      headers: answer.headers,
    });
  };
}

export function fakeLinearFile(path: string): LinearTransport {
  return async (request) => {
    const data = FakeLinearSchema.parse(
      JSON.parse(await readFile(path, 'utf8')),
    );
    const before = JSON.stringify(data);
    const answer = await fakeLinear(data)(request);
    const after = JSON.stringify(data);
    if (after !== before) await writeFile(path, after);
    return answer;
  };
}
