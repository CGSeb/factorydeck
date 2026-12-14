import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  gitHostIssue,
  gitHostProject,
  project,
  trackerConnection,
} from '../db/schema.ts';
import {
  DEMO_JIRA_EMAIL,
  DEMO_JIRA_SITE,
  DEMO_JIRA_TOKEN,
  type FakeJiraData,
  fakeJira,
} from '../demo/fake-jira.ts';
import type { FakeJiraWorkflow } from '../demo/fake-jira-writes.ts';
import type { StageLabels } from '../git-host/outcome.ts';
import { START } from '../test/auth-app.ts';
import { LABELS, SHOP, answersTest } from '../test/answers.ts';
import { KEY } from '../test/git-host-token.ts';
import { jiraSite, jiraTicket } from '../test/jira-collect.ts';
import { encryptSecret } from '../team/token-cipher.ts';
import { adfFromText } from '../trackers/jira-adf.ts';

const t = answersTest();

const NEEDS_SPEC_AT = '2026-03-12T09:00:00.000Z';
const NOW = new Date('2026-03-13T10:00:00.000Z');

const JIRA_LABELS: StageLabels = {
  ...LABELS,
  needs_spec: 'Needs spec',
  ready: 'Ready for agent',
};

const QUESTIONS_ADF = {
  type: 'doc',
  version: 1,
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Which ' },
        { type: 'text', text: 'format', marks: [{ type: 'strong' }] },
        { type: 'text', text: '?' },
      ],
    },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'the spec',
                  marks: [
                    { type: 'link', attrs: { href: 'https://x.io/spec' } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const TO_READY: FakeJiraWorkflow = {
  'Needs spec': [
    { id: '11', name: 'Start', to: 'In Progress' },
    { id: '21', name: 'Answered', to: 'Ready for agent' },
  ],
};

function workspace(workflow: FakeJiraWorkflow = TO_READY): FakeJiraData {
  const site = jiraSite([
    jiraTicket(4, {
      status: 'Needs spec',
      updated: NEEDS_SPEC_AT,
      comments: [
        {
          id: '10001',
          author: 'Spec Agent',
          created: '2026-03-12T09:59:00.000+0100',
          body: QUESTIONS_ADF,
        },
        {
          id: '10002',
          author: 'Ana',
          created: '2026-03-12T09:30:00.000Z',
          body: adfFromText('Thinking about it.'),
        },
      ],
    }),
  ]);
  return {
    ...site,
    myself: { accountId: 'account-bot', displayName: 'FactoryDeck Bot' },
    projects: (site.projects ?? []).map((found) =>
      found.key === 'ABC' ? { ...found, workflow } : found,
    ),
  };
}

async function onJira(
  data: FakeJiraData = workspace(),
  ciphertext?: string,
): Promise<FakeJiraData> {
  const [connection] = await t.h.db
    .insert(trackerConnection)
    .values({
      kind: 'jira',
      name: 'Acme Jira',
      site: DEMO_JIRA_SITE,
      email: DEMO_JIRA_EMAIL,
      defaultScope: 'ABC',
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
        encryptSecret(
          Buffer.from(KEY, 'base64'),
          { kind: 'connection', connectionId: id },
          DEMO_JIRA_TOKEN,
        ),
    })
    .where(eq(trackerConnection.id, id));
  await t.h.db
    .update(project)
    .set({ trackerConnectionId: id, tokenCiphertext: null })
    .where(eq(project.remote, SHOP));
  await t.h.db
    .update(gitHostProject)
    .set({ stageLabels: JIRA_LABELS })
    .where(eq(gitHostProject.remote, SHOP));
  await t.h.db.insert(gitHostIssue).values({
    remote: SHOP,
    ref: 'ABC-4',
    number: null,
    title: 'Export',
    state: 'open',
    labels: [{ name: 'Needs spec', color: null }],
    url: `${DEMO_JIRA_SITE}/browse/ABC-4`,
    createdAt: START,
    updatedAt: START,
    needsSpec: [{ added: true, at: NEEDS_SPEC_AT }],
  });
  t.h.jira = fakeJira(data, () => NOW);
  return data;
}

const ANSWER_PATH = '/api/features/ABC-4/answer?project=shop';
const QUESTIONS_PATH = '/api/features/ABC-4/questions?project=shop';
const QUESTIONS_URL = `${DEMO_JIRA_SITE}/browse/ABC-4?focusedCommentId=10001`;

describe('questions of a Jira ticket', () => {
  it('reads the questions comment from the Jira comments as text, with the tracker', async () => {
    await onJira();
    expect(await t.get(QUESTIONS_PATH)).toEqual({
      status: 200,
      body: {
        questions: {
          url: QUESTIONS_URL,
          author: 'Spec Agent',
          createdAt: '2026-03-12T08:59:00.000Z',
          body: 'Which format?\n\n- the spec (https://x.io/spec)',
        },
        gitHost: 'github',
        tracker: 'jira',
      },
    });
    expect(await t.hostCalls()).toEqual([]);
  });

  it('answers a Jira refusal with 502 and its message', async () => {
    await onJira({ ...workspace(), token: 'other' });
    expect(await t.get(QUESTIONS_PATH)).toEqual({
      status: 502,
      body: { error: "Jira refused the project's email and API token." },
    });
  });

  it('answers 409 when the secret key is missing or the Jira token cannot be read', async () => {
    await onJira(workspace(), 'v1:unused');
    expect(await t.get(QUESTIONS_PATH)).toEqual({
      status: 409,
      body: { error: 'Token cannot be decrypted: set it again' },
    });
    expect(await t.post(ANSWER_PATH, { answer: 'Blue.' })).toEqual({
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

describe('answers on a Jira ticket', () => {
  it('posts the answer as an ADF comment, moves the ticket to Ready for agent and queues the job', async () => {
    const data = await onJira();
    const answered = await t.post(ANSWER_PATH, {
      answer: 'CSV, see https://x.io/csv.',
    });
    expect(answered).toMatchObject({
      status: 201,
      body: { state: 'queued', kind: 'answer' },
    });
    expect(answered.body).not.toHaveProperty('warning');
    const [ticket] = data.tickets ?? [];
    expect(ticket?.status).toBe('Ready for agent');
    expect(ticket?.changelog?.at(-1)).toMatchObject({
      created: NOW.toISOString(),
      items: [{ fromString: 'Needs spec', toString: 'Ready for agent' }],
    });
    const posted = ticket?.comments?.at(-1);
    expect(posted).toMatchObject({
      id: '10003',
      author: 'FactoryDeck Bot',
      body: adfFromText('CSV, see https://x.io/csv.\n\n— Ada on FactoryDeck'),
    });
    expect(await t.jobs()).toEqual([
      expect.objectContaining({
        issueRef: 'ABC-4',
        kind: 'answer',
        commentUrl: `${DEMO_JIRA_SITE}/browse/ABC-4?focusedCommentId=10003`,
        state: 'queued',
      }),
    ]);
    expect(await t.hostCalls()).toEqual([]);
  });

  it('warns when the comment is posted but no transition leads to the ready status', async () => {
    const data = await onJira(
      workspace({
        'Needs spec': [{ id: '11', name: 'Start', to: 'In Progress' }],
      }),
    );
    const answered = await t.post(ANSWER_PATH, { answer: 'CSV.' });
    expect(answered).toMatchObject({
      status: 201,
      body: {
        warning:
          "Your answer is posted, but the ticket's status could not be changed: No Jira transition moves ABC-4 to Ready for agent.",
      },
    });
    expect(data.tickets?.[0]?.status).toBe('Needs spec');
    expect(data.tickets?.[0]?.comments).toHaveLength(3);
    expect(await t.jobs()).toHaveLength(1);
  });

  it('refuses with 502 when Jira refuses the comment, and queues no job', async () => {
    await onJira({ ...workspace(), fail: 'rate-limited' });
    expect(await t.post(ANSWER_PATH, { answer: 'CSV.' })).toEqual({
      status: 502,
      body: {
        error: "Jira's rate limit is reached; try again in a few minutes.",
      },
    });
    expect(await t.jobs()).toEqual([]);
  });

  it('refuses with 502 and the ticket key when Jira no longer has the ticket', async () => {
    await onJira({ ...workspace(), tickets: [] });
    expect(await t.post(ANSWER_PATH, { answer: 'CSV.' })).toEqual({
      status: 502,
      body: { error: 'Jira has no ticket ABC-4.' },
    });
    expect(await t.jobs()).toEqual([]);
  });
});
