import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { trackerConnection } from '../db/schema.ts';
import {
  DEMO_LINEAR,
  DEMO_LINEAR_KEY,
  fakeLinear,
} from '../demo/fake-linear.ts';
import {
  DEMO_JIRA,
  DEMO_JIRA_EMAIL,
  DEMO_JIRA_TOKEN,
  type FakeJiraData,
  fakeJira,
} from '../demo/fake-jira.ts';
import type { JiraRequest } from '../trackers/jira.ts';
import type { LinearRequest } from '../trackers/linear.ts';
import { signedIn } from './auth-app.ts';
import { h } from './team-status.ts';

export const TRACKERS = '/api/admin/trackers';
export const SECRET = Buffer.alloc(32, 5).toString('base64');
export const SECRET_BYTES = Buffer.from(SECRET, 'base64');
export const GOOD_KEY = DEMO_LINEAR_KEY;

export interface Answer {
  status: number;
  body: unknown;
}

export function useFakeLinear(): LinearRequest[] {
  const calls: LinearRequest[] = [];
  const fake = fakeLinear(DEMO_LINEAR);
  h.secretKey = SECRET;
  h.linear = (request) => {
    calls.push(request);
    return fake(request);
  };
  return calls;
}

export const JIRA_EMAIL = DEMO_JIRA_EMAIL;
export const JIRA_TOKEN = DEMO_JIRA_TOKEN;

export const JIRA = {
  kind: 'jira',
  name: 'Acme Jira',
  site: 'Example',
  email: JIRA_EMAIL,
  team: 'ABC',
  token: JIRA_TOKEN,
};

export function useFakeJira(data: FakeJiraData = DEMO_JIRA): JiraRequest[] {
  const calls: JiraRequest[] = [];
  const fake = fakeJira(data);
  h.secretKey = SECRET;
  h.jira = (request) => {
    calls.push(request);
    return fake(request);
  };
  return calls;
}

export async function createdJira(
  cookie: string,
  fields: Record<string, unknown> = {},
): Promise<number> {
  const answer = await create(cookie, { ...JIRA, ...fields });
  if (answer.status !== 201) {
    throw new Error(`Not created: ${JSON.stringify(answer)}`);
  }
  return z.object({ id: z.number() }).parse(answer.body).id;
}

export async function asManager(): Promise<string> {
  await h.addAccount('ada@example.test', { role: 'manager', name: 'Ada' });
  return signedIn(h.app(), 'ada@example.test');
}

export async function asDev(): Promise<string> {
  await h.addAccount('bob@example.test', { role: 'dev', name: 'Bob' });
  return signedIn(h.app(), 'bob@example.test');
}

export async function call(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  cookie: string,
  body?: unknown,
): Promise<Answer> {
  const response = await h.app().request(path, {
    method,
    headers: { cookie, 'content-type': 'application/json' },
    ...(body === undefined
      ? {}
      : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: text === '' ? null : (JSON.parse(text) as unknown),
  };
}

export function create(cookie: string, body: unknown): Promise<Answer> {
  return call('POST', TRACKERS, cookie, body);
}

export function change(
  cookie: string,
  id: number | string,
  body: unknown,
): Promise<Answer> {
  return call('PATCH', `${TRACKERS}/${String(id)}`, cookie, body);
}

export async function created(
  cookie: string,
  name = 'Acme Linear',
  team = 'ENG',
): Promise<number> {
  const answer = await create(cookie, {
    kind: 'linear',
    name,
    team,
    token: GOOD_KEY,
  });
  if (answer.status !== 201) {
    throw new Error(`Not created: ${JSON.stringify(answer)}`);
  }
  return z.object({ id: z.number() }).parse(answer.body).id;
}

export async function stored(
  id: number,
): Promise<typeof trackerConnection.$inferSelect | undefined> {
  const [row] = await h.db
    .select()
    .from(trackerConnection)
    .where(eq(trackerConnection.id, id));
  return row;
}

export async function storedCount(): Promise<number> {
  return (await h.db.select().from(trackerConnection)).length;
}
