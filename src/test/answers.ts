import { existsSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach } from 'vitest';
import { gitHostIssue, gitHostProject, job, project } from '../db/schema.ts';
import type { StageLabels } from '../git-host/outcome.ts';
import type { LabelChange } from '../git-host/types.ts';
import { encryptSecret } from '../team/token-cipher.ts';
import { type AuthHarness, START, authHarness, signedIn } from './auth-app.ts';
import type { ScratchOptions } from './postgres.ts';
import { type FakeHostCli, fakeHostCli } from './fake-host-cli.ts';
import { KEY } from './git-host-token.ts';

export const SHOP = 'github.com/owner/shop';
export const LAB = 'git.example.test/group/lab';
export const BARE = 'github.com/owner/bare';
export const SHOP_ISSUE = 'repos/owner/shop/issues';
export const LAB_ISSUE = 'projects/group%2Flab/issues';

export const LABELS: StageLabels = {
  blocked: 'agent:blocked',
  needs_spec: 'agent:needs-spec',
  review: 'agent:review',
  working: 'agent:working',
  ready: 'agent:ready',
};

export interface Answer {
  status: number;
  body: unknown;
}

export interface AnswersTest {
  readonly h: AuthHarness;
  readonly fake: FakeHostCli;
  ada: { id: number; cookie: string };
  bob: { id: number; cookie: string };
  ids: Record<'shop' | 'lab' | 'bare', number>;
  get: (path: string, cookie?: string | null) => Promise<Answer>;
  post: (
    path: string,
    body: unknown,
    cookie?: string | null,
  ) => Promise<Answer>;
  issue: (
    remote: string,
    number: number,
    options?: {
      state?: string;
      labels?: string[];
      needsSpec?: LabelChange[];
      url?: string;
    },
  ) => Promise<void>;
  waiting: (remote: string, number: number) => Promise<void>;
  jobs: () => Promise<(typeof job.$inferSelect)[]>;
  addJob: (
    projectId: number,
    issue: number,
    state: 'queued' | 'running',
  ) => Promise<number>;
  whenExists: (path: string) => Promise<void>;
  hostCalls: () => Promise<string[][]>;
}

async function addProject(
  h: AuthHarness,
  values: { slug: string; name: string; remote: string; gitHost?: string },
  token: string | null,
): Promise<number> {
  const [row] = await h.db
    .insert(project)
    .values({ ...values, createdAt: START })
    .returning({ id: project.id });
  const id = row?.id ?? 0;
  if (token !== null) {
    await h.db
      .update(project)
      .set({
        tokenCiphertext: encryptSecret(
          Buffer.from(KEY, 'base64'),
          { kind: 'project', projectId: id },
          token,
        ),
      })
      .where(eq(project.id, id));
  }
  return id;
}

async function send(
  h: AuthHarness,
  method: 'GET' | 'POST',
  path: string,
  { body, cookie }: { body?: unknown; cookie: string | null },
): Promise<Answer> {
  const headers: Record<string, string> = {};
  if (cookie !== null) headers['cookie'] = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await h.app().request(path, {
    method,
    headers,
    ...(body === undefined
      ? {}
      : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  return { status: response.status, body: (await response.json()) as unknown };
}

async function setUp(test: AnswersTest, h: AuthHarness): Promise<void> {
  test.ada.id = await h.addAccount('ada@example.test', { name: 'Ada' });
  test.bob.id = await h.addAccount('bob@example.test', {
    name: 'Bob',
    role: 'manager',
  });
  test.ada.cookie = await signedIn(h.app(), 'ada@example.test');
  test.bob.cookie = await signedIn(h.app(), 'bob@example.test');
  test.ids.shop = await addProject(
    h,
    { slug: 'shop', name: 'Shop', remote: SHOP },
    'ghp_shop',
  );
  test.ids.lab = await addProject(
    h,
    { slug: 'lab', name: 'Lab', remote: LAB, gitHost: 'gitlab' },
    'glpat_lab',
  );
  test.ids.bare = await addProject(
    h,
    { slug: 'bare', name: 'Bare', remote: BARE },
    null,
  );
  await h.db.insert(gitHostProject).values([
    { remote: SHOP, agent: 'codex', stageLabels: LABELS },
    { remote: LAB, stageLabels: LABELS },
    { remote: BARE, stageLabels: LABELS },
  ]);
}

type Current = () => AuthHarness;

function issueUrl(remote: string, number: number): string {
  return remote === LAB
    ? `https://${remote}/-/issues/${String(number)}`
    : `https://${remote}/issues/${String(number)}`;
}

async function whenExists(path: string): Promise<void> {
  for (let tries = 0; tries < 200; tries += 1) {
    if (existsSync(path)) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`${path} never appeared`);
}

function rows(
  current: Current,
  creator: () => number,
): Pick<AnswersTest, 'issue' | 'waiting' | 'jobs' | 'addJob'> {
  const issue: AnswersTest['issue'] = async (remote, number, options = {}) => {
    await current()
      .db.insert(gitHostIssue)
      .values({
        remote,
        ref: String(number),
        number,
        title: `Issue ${String(number)}`,
        state: options.state ?? 'open',
        labels: (options.labels ?? []).map((name) => ({ name, color: null })),
        url: options.url ?? issueUrl(remote, number),
        createdAt: START,
        updatedAt: START,
        needsSpec: options.needsSpec ?? [],
      });
  };
  return {
    issue,
    waiting: (remote, number) =>
      issue(remote, number, {
        labels: ['spec', LABELS.needs_spec],
        needsSpec: [{ added: true, at: '2026-03-12T09:00:00.000Z' }],
      }),
    jobs: () => current().db.select().from(job).orderBy(job.id),
    addJob: async (projectId, issueNumber, state) => {
      const [row] = await current()
        .db.insert(job)
        .values({
          projectId,
          issueRef: String(issueNumber),
          agent: 'codex',
          state,
          createdBy: creator(),
          createdAt: START,
          queuedAt: START,
        })
        .returning({ id: job.id });
      return row?.id ?? 0;
    },
  };
}

async function started(
  options: ScratchOptions,
): Promise<{ h: AuthHarness; fake: FakeHostCli }> {
  const h = await authHarness(options);
  const fake = await fakeHostCli();
  h.secretKey = KEY;
  h.hostCliOptions = fake.options({
    PATH: process.env['PATH'] ?? '',
    GH_TOKEN: 'server-token',
    SECRET_OF_THE_SERVER: 'nope',
  });
  return { h, fake };
}

export function answersTest(options: ScratchOptions = {}): AnswersTest {
  let harness: AuthHarness | undefined;
  let cli: FakeHostCli | undefined;
  const current = (): AuthHarness => {
    if (harness === undefined) throw new Error('No harness yet');
    return harness;
  };
  const test: AnswersTest = {
    get h() {
      return current();
    },
    get fake() {
      if (cli === undefined) throw new Error('No fake CLI yet');
      return cli;
    },
    ada: { id: 0, cookie: '' },
    bob: { id: 0, cookie: '' },
    ids: { shop: 0, lab: 0, bare: 0 },
    get: (path, cookie) =>
      send(current(), 'GET', path, {
        cookie: cookie === undefined ? test.ada.cookie : cookie,
      }),
    post: (path, body, cookie) =>
      send(current(), 'POST', path, {
        body,
        cookie: cookie === undefined ? test.ada.cookie : cookie,
      }),
    ...rows(current, () => test.ada.id),
    whenExists,
    hostCalls: async () => (await test.fake.calls()).map((call) => call.args),
  };
  beforeEach(async () => {
    ({ h: harness, fake: cli } = await started(options));
    await setUp(test, harness);
  });
  afterEach(async () => {
    await cli?.remove();
    await current().close();
  });
  return test;
}

export const COMMENTS = `${SHOP_ISSUE}/12/comments`;
export const ADD_LABEL = `${SHOP_ISSUE}/12/labels`;
export const REMOVE_LABEL = `${SHOP_ISSUE}/12/labels/agent%3Aneeds-spec`;
export const COMMENT_URL =
  'https://github.com/owner/shop/issues/12#issuecomment-77';

export async function githubAccepts(fake: FakeHostCli): Promise<void> {
  await fake.answer(COMMENTS, {
    status: 200,
    body: { id: 77, html_url: COMMENT_URL },
  });
  await fake.answer(ADD_LABEL, { status: 200, body: [] });
  await fake.answer(REMOVE_LABEL, { status: 200, text: '' });
}

export function answerOf(
  t: AnswersTest,
): (
  issue: number | string,
  body: unknown,
  project?: string,
) => Promise<Answer> {
  return (issue, body, project = 'shop') =>
    t.post(`/api/features/${String(issue)}/answer?project=${project}`, body);
}
