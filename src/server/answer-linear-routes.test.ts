import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { project, trackerConnection } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { LABELS, SHOP, answersTest } from '../test/answers.ts';
import { addKeyIssue } from '../test/key-issue.ts';

const t = answersTest();

async function onLinear(): Promise<void> {
  const [connection] = await t.h.db
    .insert(trackerConnection)
    .values({
      kind: 'linear',
      name: 'Acme Linear',
      site: 'example',
      defaultScope: 'ENG',
      tokenCiphertext: 'v1:unused',
      tokenSetAt: START,
      createdAt: START,
    })
    .returning({ id: trackerConnection.id });
  await t.h.db
    .update(project)
    .set({ trackerConnectionId: connection?.id ?? null })
    .where(eq(project.remote, SHOP));
}

describe('questions and answers of a project on Linear', () => {
  it('answers no questions, without calling the git host', async () => {
    await onLinear();
    await addKeyIssue(t.h.db, SHOP, 'ENG-12', [LABELS.needs_spec]);
    expect(await t.get('/api/features/ENG-12/questions?project=shop')).toEqual({
      status: 200,
      body: { questions: null },
    });
    expect(await t.get('/api/features/12/questions?project=shop')).toEqual({
      status: 200,
      body: { questions: null },
    });
    expect(await t.hostCalls()).toEqual([]);
  });

  it('refuses an answer with 409, without calling the git host or queueing a job', async () => {
    await onLinear();
    await addKeyIssue(t.h.db, SHOP, 'ENG-12', [LABELS.needs_spec]);
    expect(
      await t.post('/api/features/ENG-12/answer?project=shop', {
        answer: 'Blue.',
      }),
    ).toEqual({
      status: 409,
      body: { error: 'Answers on Linear tickets are not available yet' },
    });
    expect(await t.hostCalls()).toEqual([]);
    expect(await t.jobs()).toEqual([]);
  });
});
