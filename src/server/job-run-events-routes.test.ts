import { describe, expect, it } from 'vitest';
import { jobEvent } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { jobsTest } from '../test/jobs.ts';

const t = jobsTest();

function path(job: number, run: number | string, query = ''): string {
  return `/api/jobs/${String(job)}/runs/${String(run)}/events${query}`;
}

describe('GET /api/jobs/<id>/runs/<run id>/events', () => {
  it('answers the events after the cursor, by sequence, and whether the run ended', async () => {
    const id = await t.addJob({ issueNumber: 1, state: 'running' });
    const run = await t.addRun(id, { attempt: 1 });
    for (const sequence of [1, 2, 3]) {
      await t.addEvent(run, sequence, 'text', `line ${String(sequence)}`);
    }
    const event = (sequence: number) => ({
      sequence,
      time: START.toISOString(),
      kind: 'text',
      message: `line ${String(sequence)}`,
      step: null,
    });
    expect(await t.send('GET', path(id, run))).toEqual({
      status: 200,
      body: { cursor: 3, events: [event(1), event(2), event(3)], ended: false },
    });
    expect(await t.send('GET', path(id, run, '?after=2'))).toEqual({
      status: 200,
      body: { cursor: 3, events: [event(3)], ended: false },
    });
    const ended = await t.addRun(id, {
      attempt: 2,
      endedAt: START,
      outcome: 'lost',
    });
    expect(await t.send('GET', path(id, ended, '?after=7'))).toEqual({
      status: 200,
      body: { cursor: 7, events: [], ended: true },
    });
  });

  it('answers at most 500 events', async () => {
    const id = await t.addJob({ issueNumber: 1, state: 'running' });
    const run = await t.addRun(id, { attempt: 1 });
    await t.h.db.insert(jobEvent).values(
      Array.from({ length: 501 }, (_, i) => ({
        runId: run,
        sequence: i + 1,
        time: START,
        kind: 'text',
        message: 'x',
      })),
    );
    const answer = await t.send('GET', path(id, run));
    const body = answer.body as { cursor: number; events: unknown[] };
    expect(body.events).toHaveLength(500);
    expect(body.cursor).toBe(500);
  });

  it('refuses a cursor that is not a whole number, then unknown jobs and runs', async () => {
    const id = await t.addJob({ issueNumber: 1, state: 'running' });
    const run = await t.addRun(id, { attempt: 1 });
    const other = await t.addJob({ issueNumber: 2, state: 'running' });
    const theirs = await t.addRun(other, { attempt: 1 });
    for (const after of ['-1', '1.5', 'x', '']) {
      expect(await t.send('GET', path(9_999, run, `?after=${after}`))).toEqual({
        status: 400,
        body: { error: 'after must be a whole number' },
      });
    }
    const jobGone = { status: 404, body: { error: 'Job not found' } };
    const runGone = { status: 404, body: { error: 'Run not found' } };
    expect(await t.send('GET', path(9_999, run))).toEqual(jobGone);
    expect(await t.send('GET', path(9_999, 'x'))).toEqual(jobGone);
    expect(
      await t.send('GET', `/api/jobs/x/runs/${String(run)}/events`),
    ).toEqual(jobGone);
    expect(await t.send('GET', path(id, theirs))).toEqual(runGone);
    expect(await t.send('GET', path(id, 9_999))).toEqual(runGone);
    expect(await t.send('GET', path(id, 'x'))).toEqual(runGone);
  });

  it('needs a signed-in account and answers 503 while the database is down', async () => {
    const id = await t.addJob({ issueNumber: 1, state: 'running' });
    const run = await t.addRun(id, { attempt: 1 });
    expect(await t.send('GET', path(id, run), { cookie: null })).toEqual({
      status: 401,
      body: { error: 'Not signed in' },
    });
    const down = await t.h.app(false).request(path(id, run), {
      headers: { cookie: t.ada.cookie },
    });
    expect(down.status).toBe(503);
  });
});
