import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  gitHostIssue,
  gitHostProject,
  project,
  trackerConnection,
} from '../db/schema.ts';
import { type FakeLinearData, fakeLinear } from '../demo/fake-linear.ts';
import type { StageLabels } from '../git-host/outcome.ts';
import { START } from '../test/auth-app.ts';
import { LABELS, SHOP, answersTest } from '../test/answers.ts';
import { KEY } from '../test/git-host-token.ts';
import { encryptConnectionToken } from '../team/token-cipher.ts';

const t = answersTest();

const LINEAR_KEY = 'lin_api_shop';
const NEEDS_SPEC_AT = '2026-03-12T09:00:00.000Z';
const QUESTIONS_URL = 'https://linear.app/example/issue/ENG-12#comment-asked';

const LINEAR_LABELS: StageLabels = {
  ...LABELS,
  needs_spec: 'Needs spec',
  ready: 'Ready',
};

function workspace(
  statuses: string[] = ['Needs spec', 'Ready'],
): FakeLinearData {
  return {
    key: LINEAR_KEY,
    viewer: { id: 'user-bot', name: 'FactoryDeck' },
    organization: { urlKey: 'example', name: 'Example' },
    teams: [
      {
        id: 'team-eng',
        key: 'ENG',
        name: 'Engineering',
        states: statuses.map((name) => ({
          id: `state-${name.toLowerCase().replace(' ', '-')}`,
          name,
          type: 'unstarted',
        })),
      },
    ],
    issues: [
      {
        id: 'issue-12',
        identifier: 'ENG-12',
        team: 'ENG',
        title: 'Export',
        state: 'Needs spec',
        createdAt: '2026-03-10T09:00:00.000Z',
        updatedAt: NEEDS_SPEC_AT,
        comments: [
          {
            id: 'asked',
            body: 'Which **format**?',
            createdAt: '2026-03-12T08:59:00.000Z',
            user: { name: 'Spec Agent', displayName: 'spec-agent' },
          },
          {
            id: 'replied',
            body: 'Thinking about it.',
            createdAt: '2026-03-12T09:30:00.000Z',
            user: null,
            parent: 'asked',
          },
        ],
      },
    ],
  };
}

async function onLinear(
  data: FakeLinearData = workspace(),
  ciphertext?: string,
): Promise<FakeLinearData> {
  const [connection] = await t.h.db
    .insert(trackerConnection)
    .values({
      kind: 'linear',
      name: 'Acme Linear',
      site: 'example',
      defaultScope: 'ENG',
      tokenCiphertext: 'pending',
      tokenSetAt: START,
      createdAt: START,
    })
    .returning({ id: trackerConnection.id });
  const id = connection?.id ?? 0;
  await t.h.db
    .update(trackerConnection)
    .set({
      tokenCiphertext:
        ciphertext ??
        encryptConnectionToken(Buffer.from(KEY, 'base64'), id, LINEAR_KEY),
    })
    .where(eq(trackerConnection.id, id));
  await t.h.db
    .update(project)
    .set({ trackerConnectionId: id })
    .where(eq(project.remote, SHOP));
  await t.h.db
    .update(gitHostProject)
    .set({ stageLabels: LINEAR_LABELS })
    .where(eq(gitHostProject.remote, SHOP));
  await t.h.db.insert(gitHostIssue).values({
    remote: SHOP,
    ref: 'ENG-12',
    number: null,
    title: 'Export',
    state: 'open',
    labels: [{ name: 'Needs spec', color: null }],
    url: 'https://linear.app/example/issue/ENG-12',
    createdAt: START,
    updatedAt: START,
    needsSpec: [{ added: true, at: NEEDS_SPEC_AT }],
  });
  t.h.linear = fakeLinear(data, () => new Date('2026-03-13T10:00:00.000Z'));
  return data;
}

const ANSWER_PATH = '/api/features/ENG-12/answer?project=shop';
const QUESTIONS_PATH = '/api/features/ENG-12/questions?project=shop';

describe('questions of a Linear ticket', () => {
  it('reads the questions comment from the Linear comments, with the tracker', async () => {
    await onLinear();
    expect(await t.get(QUESTIONS_PATH)).toEqual({
      status: 200,
      body: {
        questions: {
          url: QUESTIONS_URL,
          author: 'spec-agent',
          createdAt: '2026-03-12T08:59:00.000Z',
          body: 'Which **format**?',
        },
        gitHost: 'github',
        tracker: 'linear',
      },
    });
    expect(await t.hostCalls()).toEqual([]);
  });

  it('answers 404 for a number on a Linear project', async () => {
    await onLinear();
    expect(await t.get('/api/features/12/questions?project=shop')).toEqual({
      status: 404,
      body: { error: 'Issue not found' },
    });
  });

  it('answers a Linear refusal with 502 and its message', async () => {
    await onLinear({ ...workspace(), key: 'lin_api_other' });
    expect(await t.get(QUESTIONS_PATH)).toEqual({
      status: 502,
      body: { error: "Linear refused the project's API key." },
    });
  });

  it('answers 409 when the secret key is missing or the Linear key cannot be read', async () => {
    await onLinear(workspace(), 'v1:unused');
    expect(await t.get(QUESTIONS_PATH)).toEqual({
      status: 409,
      body: { error: 'Token cannot be decrypted: set it again' },
    });
    t.h.secretKey = undefined;
    expect(await t.get(QUESTIONS_PATH)).toEqual({
      status: 409,
      body: { error: 'No secret key: set FACTORYDECK_SECRET_KEY' },
    });
    expect(await t.post(ANSWER_PATH, { answer: 'Blue.' })).toEqual({
      status: 409,
      body: { error: 'No secret key: set FACTORYDECK_SECRET_KEY' },
    });
    expect(await t.jobs()).toEqual([]);
  });
});

describe('a ticket of a project on a Jira connection', () => {
  it('has no questions and takes no answer yet, without calling the git host or a tracker', async () => {
    await onLinear();
    await t.h.db.update(trackerConnection).set({ kind: 'jira' });
    let trackerCalls = 0;
    t.h.linear = () => {
      trackerCalls += 1;
      return Promise.reject(new Error('No tracker call expected'));
    };
    expect(await t.get(QUESTIONS_PATH)).toEqual({
      status: 200,
      body: { questions: null },
    });
    expect(await t.post(ANSWER_PATH, { answer: 'Blue.' })).toEqual({
      status: 409,
      body: { error: 'Answers on Jira tickets are not available yet' },
    });
    expect(trackerCalls).toBe(0);
    expect(await t.hostCalls()).toEqual([]);
    expect(await t.jobs()).toEqual([]);
  });
});

describe('answers on a Linear ticket', () => {
  it('posts the answer as a Linear comment, moves the ticket to Ready and queues the job', async () => {
    const data = await onLinear();
    await t.h.db
      .update(project)
      .set({ tokenCiphertext: null })
      .where(eq(project.remote, SHOP));
    const answered = await t.post(ANSWER_PATH, { answer: 'CSV.' });
    const commentUrl =
      'https://linear.app/example/issue/ENG-12#comment-posted-3';
    expect(answered).toMatchObject({
      status: 201,
      body: { state: 'queued', kind: 'answer' },
    });
    expect(answered.body).not.toHaveProperty('warning');
    const [ticket] = data.issues ?? [];
    expect(ticket?.state).toBe('Ready');
    expect(ticket?.history).toEqual([
      {
        createdAt: '2026-03-13T10:00:00.000Z',
        from: 'Needs spec',
        to: 'Ready',
      },
    ]);
    expect(ticket?.comments?.at(-1)).toMatchObject({
      body: 'CSV.\n\n— Ada on FactoryDeck',
    });
    expect(await t.jobs()).toEqual([
      expect.objectContaining({
        issueRef: 'ENG-12',
        kind: 'answer',
        commentUrl,
        state: 'queued',
      }),
    ]);
    expect(await t.hostCalls()).toEqual([]);
  });

  it('warns when the comment is posted but the team has no such status', async () => {
    const data = await onLinear(workspace(['Needs spec']));
    const answered = await t.post(ANSWER_PATH, { answer: 'CSV.' });
    expect(answered).toMatchObject({
      status: 201,
      body: {
        warning:
          "Your answer is posted, but the ticket's status could not be changed: Linear team ENG has no status Ready.",
      },
    });
    expect(data.issues?.[0]?.state).toBe('Needs spec');
    expect(await t.jobs()).toHaveLength(1);
  });

  it('refuses with 502 when Linear refuses the comment, and queues no job', async () => {
    await onLinear({ ...workspace(), fail: 'rate-limited' });
    expect(await t.post(ANSWER_PATH, { answer: 'CSV.' })).toEqual({
      status: 502,
      body: {
        error: "Linear's rate limit is reached; try again in a few minutes.",
      },
    });
    expect(await t.jobs()).toEqual([]);
  });

  it('refuses a second answer while the job is open', async () => {
    await onLinear();
    await t.post(ANSWER_PATH, { answer: 'CSV.' });
    expect(await t.post(ANSWER_PATH, { answer: 'Again.' })).toMatchObject({
      status: 409,
      body: { error: 'Issue ENG-12 already has a job' },
    });
  });
});
