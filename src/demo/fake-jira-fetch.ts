import { readFile, writeFile } from 'node:fs/promises';
import type { JiraRequest, JiraTransport } from '../trackers/jira.ts';
import { FakeJiraSchema, fakeJira } from './fake-jira.ts';

export const FAKE_JIRA_FILE = 'FACTORYDECK_FAKE_JIRA';

export function fakeJiraFile(path: string): JiraTransport {
  return async (request) => {
    const data = FakeJiraSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    const before = JSON.stringify(data);
    const answer = await fakeJira(data)(request);
    const after = JSON.stringify(data);
    if (after !== before) await writeFile(path, after);
    return answer;
  };
}

const METHODS: readonly JiraRequest['method'][] = [
  'GET',
  'POST',
  'PUT',
  'DELETE',
];

function urlOf(input: Parameters<typeof fetch>[0]): URL {
  if (input instanceof Request) return new URL(input.url);
  return input instanceof URL ? input : new URL(input);
}

function credentialsOf(authorization: string | null): {
  email: string;
  token: string;
} {
  const encoded = /^Basic (.+)$/.exec(authorization ?? '')?.[1] ?? '';
  const decoded = Buffer.from(encoded, 'base64').toString('utf8');
  const colon = decoded.indexOf(':');
  return colon < 0
    ? { email: '', token: '' }
    : { email: decoded.slice(0, colon), token: decoded.slice(colon + 1) };
}

function methodOf(value: string | undefined): JiraRequest['method'] {
  return METHODS.find((method) => method === value?.toUpperCase()) ?? 'GET';
}

export function withFakeJira(
  realFetch: typeof fetch,
  transport: JiraTransport,
): typeof fetch {
  return async (input, init) => {
    const url = urlOf(input);
    if (!url.hostname.endsWith('.atlassian.net')) return realFetch(input, init);
    const headers = new Headers(init?.headers);
    const answer = await transport({
      site: url.origin,
      ...credentialsOf(headers.get('authorization')),
      method: methodOf(init?.method),
      path: url.pathname,
      query: Object.fromEntries(url.searchParams.entries()),
      ...(typeof init?.body === 'string'
        ? { body: JSON.parse(init.body) as unknown }
        : {}),
      ...(init?.signal ? { signal: init.signal } : {}),
    });
    return new Response(answer.body === '' ? null : answer.body, {
      status: answer.status,
      headers: answer.headers,
    });
  };
}
