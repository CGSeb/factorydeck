import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostProject, job, project } from '../db/schema.ts';
import {
  ADD_LABEL,
  COMMENTS,
  COMMENT_URL,
  LAB,
  LAB_ISSUE,
  REMOVE_LABEL,
  SHOP,
  answerOf,
  answersTest,
  githubAccepts as accepts,
} from '../test/answers.ts';
import { START } from '../test/auth-app.ts';

const t = answersTest();
const answer = answerOf(t);
const githubAccepts = () => accepts(t.fake);

describe('POST /api/features/<n>/answer', () => {
  it('posts the answer, moves the labels and queues an answer job on GitHub', async () => {
    await t.h.db
      .update(project)
      .set({ runnerLabels: ['gpu'], model: 'opus', effort: 'medium' })
      .where(eq(project.slug, 'shop'));
    await t.h.db
      .update(gitHostProject)
      .set({ roleAgents: ['codex', 'claude-code'] })
      .where(eq(gitHostProject.remote, SHOP));
    await t.waiting(SHOP, 12);
    await githubAccepts();
    const sent = await answer(12, {
      answer: '  Blue,\u0000 please.\n',
      extra: true,
    });
    expect(
      await t.h.db.select({ roleAgents: job.roleAgents }).from(job),
    ).toEqual([{ roleAgents: ['codex', 'claude-code'] }]);
    expect(sent).toEqual({
      status: 201,
      body: {
        id: expect.any(Number) as number,
        project: 'shop',
        projectName: 'Shop',
        issue: { number: 12, reference: '12', title: 'Issue 12' },
        issueKind: 'feature',
        agent: 'codex',
        kind: 'answer',
        runsOn: ['gpu'],
        auto: false,
        commentUrl: COMMENT_URL,
        pullRequest: null,
        state: 'queued',
        createdBy: { id: t.ada.id, name: 'Ada' },
        createdAt: START.toISOString(),
        queuedAt: START.toISOString(),
        startedAt: null,
        finishedAt: null,
        runner: null,
        result: null,
        failure: null,
        cancelRequested: false,
        waitingFor: {
          agent: 'codex',
          labels: [],
          project: false,
          tracker: null,
        },
        waitingOn: [],
        waitingOnReferences: [],
        lastAction: null,
        pausedUntil: null,
        model: 'opus',
        effort: 'medium',
      },
    });
    const calls = await t.fake.calls();
    expect(calls.map((call) => call.args)).toEqual([
      [
        'api',
        '--hostname',
        'github.com',
        '--method',
        'POST',
        '--raw-field',
        'body=Blue, please.\n\n— Ada on FactoryDeck',
        COMMENTS,
      ],
      [
        'api',
        '--hostname',
        'github.com',
        '--method',
        'POST',
        '--raw-field',
        'labels[]=agent:ready',
        ADD_LABEL,
      ],
      ['api', '--hostname', 'github.com', '--method', 'DELETE', REMOVE_LABEL],
    ]);
    for (const call of calls) {
      expect(call.env['GH_TOKEN']).toBe('ghp_shop');
      expect(call.env['GH_PROMPT_DISABLED']).toBe('1');
      expect(call.env['SECRET_OF_THE_SERVER']).toBeUndefined();
    }
  });

  it('moves the labels in one PUT on GitLab and links the note', async () => {
    await t.waiting(LAB, 12);
    await t.fake.answer(`${LAB_ISSUE}/12/notes`, {
      status: 200,
      body: { id: 31 },
    });
    await t.fake.answer(`${LAB_ISSUE}/12`, { status: 200, body: {} });
    const sent = await t.post(
      '/api/features/12/answer?project=lab',
      { answer: 'Yes' },
      t.bob.cookie,
    );
    expect(sent).toMatchObject({
      status: 201,
      body: {
        kind: 'answer',
        agent: 'claude-code',
        commentUrl: 'https://git.example.test/group/lab/-/issues/12#note_31',
        createdBy: { id: t.bob.id, name: 'Bob' },
      },
    });
    expect(sent.body).not.toHaveProperty('warning');
    expect(await t.hostCalls()).toEqual([
      [
        'api',
        '--hostname',
        'git.example.test',
        '--method',
        'POST',
        '--raw-field',
        'body=Yes\n\n— Bob on FactoryDeck',
        `${LAB_ISSUE}/12/notes`,
      ],
      [
        'api',
        '--hostname',
        'git.example.test',
        '--method',
        'PUT',
        '--raw-field',
        'add_labels=agent:ready',
        '--raw-field',
        'remove_labels=agent:needs-spec',
        `${LAB_ISSUE}/12`,
      ],
    ]);
  });

  it('counts a needs-spec label already gone as removed', async () => {
    await t.waiting(SHOP, 12);
    await githubAccepts();
    await t.fake.answer(REMOVE_LABEL, { status: 404 });
    const sent = await answer(12, { answer: 'Blue' });
    expect(sent.status).toBe(201);
    expect(sent.body).not.toHaveProperty('warning');
  });

  it.each([
    ['not json'],
    [['Blue']],
    [{}],
    [{ answer: 7 }],
    [{ answer: null }],
    [{ answer: ' \n\t ' }],
    [{ answer: '\u0000 \u0000' }],
  ])('answers Answer is required for %j', async (body) => {
    expect(await answer(12, body, 'nowhere')).toEqual({
      status: 400,
      body: { error: 'Answer is required', field: 'answer' },
    });
  });

  it('counts the length in UTF-16 code units after trimming', async () => {
    await t.waiting(SHOP, 12);
    await githubAccepts();
    expect(
      await answer(12, { answer: '🙂'.repeat(10_001) }, 'nowhere'),
    ).toEqual({
      status: 400,
      body: {
        error: 'Answer must be at most 20000 characters',
        field: 'answer',
      },
    });
    const sent = await answer(12, { answer: ` ${'a'.repeat(20_000)} ` });
    expect(sent.status).toBe(201);
  });

  it('counts a CLI token for nothing', async () => {
    await t.waiting(SHOP, 12);
    const response = await t.h
      .app()
      .request('/api/features/12/answer?project=shop', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer fd_cli_token',
        },
        body: JSON.stringify({ answer: 'Blue' }),
      });
    expect(response.status).toBe(401);
    expect(await t.fake.calls()).toEqual([]);
  });
});
