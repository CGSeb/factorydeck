import { describe, expect, it } from 'vitest';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import { jobSubject } from './jobs-view.ts';
import { runnerRemover, runnersLoader } from './runners-api.ts';
import {
  RUNNERS_NOW,
  onlineRunner,
  quietRunner,
  runningJob,
  someRunners,
  tokenRunner,
} from './runners-fixtures.ts';
import {
  capacityText,
  freeSlotsText,
  runnersCapacity,
  removable,
  runningJobHref,
  runningJobPhase,
  runningJobStatus,
  runnersSummary,
} from './runners-view.ts';
import { opensUnderWelcome } from './welcome-routes.ts';
import { sectionLinks } from './section-links.ts';

function answering(status: number, body?: unknown) {
  const calls: { path: string; method: string }[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    calls.push({
      path: typeof input === 'string' ? input : '',
      method: init?.method ?? 'GET',
    });
    return Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
      }),
    );
  };
  return { fetchImpl, calls };
}

function failing(): typeof fetch {
  return () => Promise.reject(new TypeError('offline'));
}

describe('runnersLoader', () => {
  it('reads the runner token of a runner', async () => {
    const body = {
      status: 'ok',
      refreshSeconds: 10,
      runners: [tokenRunner],
    };
    expect(await runnersLoader(answering(200, body).fetchImpl)()).toEqual(body);
    const bad = {
      ...body,
      runners: [{ ...tokenRunner, runnerToken: { id: 3 } }],
    };
    expect(
      await runnersLoader(answering(200, bad).fetchImpl)(),
    ).toBeUndefined();
  });

  it('reads the running jobs of a runner and rejects a malformed one', async () => {
    const running = {
      id: 7,
      runId: 11,
      kind: 'build',
      project: 'atlas',
      projectName: 'Atlas',
      issue: { number: null, reference: 'ENG-123', title: null },
      issueKind: null,
      pullRequest: null,
      startedAt: '2026-03-12T09:50:00.000Z',
      pausedUntil: '2026-03-12T11:00:00.000Z',
      cancelRequested: true,
    };
    const withJobs = (runningJobs: unknown) => ({
      status: 'ok',
      refreshSeconds: 10,
      runners: [{ ...onlineRunner, runningJobs }],
    });
    const body = withJobs([
      running,
      { ...running, id: 8, runId: 12, issueKind: 'bug', pullRequest: 57 },
    ]);
    expect(await runnersLoader(answering(200, body).fetchImpl)()).toEqual(body);
    const { runningJobs: _dropped, ...missing } = onlineRunner;
    const malformed = [
      { status: 'ok', refreshSeconds: 10, runners: [missing] },
      withJobs(null),
      withJobs([{ ...running, kind: 'deploy' }]),
      withJobs([{ ...running, issue: { number: 12, reference: '#12' } }]),
      withJobs([{ ...running, issue: null }]),
      withJobs([{ ...running, runId: '11' }]),
      withJobs([{ ...running, pausedUntil: undefined }]),
      withJobs([{ ...running, cancelRequested: 'yes' }]),
      withJobs([{ ...running, issueKind: undefined }]),
      withJobs([{ ...running, issueKind: 'chore' }]),
      withJobs([{ ...running, pullRequest: undefined }]),
      withJobs([{ ...running, pullRequest: '57' }]),
      withJobs([{ ...running, pullRequest: 5.5 }]),
      withJobs([{ ...running, startedAt: null }]),
      withJobs([{ ...running, projectName: undefined }]),
    ];
    for (const bad of malformed) {
      expect(
        await runnersLoader(answering(200, bad).fetchImpl)(),
      ).toBeUndefined();
    }
  });

  it('reads whether a runner has an update and rejects a runner without it', async () => {
    const withUpdate = (updateAvailable: unknown) => ({
      status: 'ok',
      refreshSeconds: 10,
      runners: [{ ...onlineRunner, updateAvailable }],
    });
    const body = withUpdate(true);
    expect(await runnersLoader(answering(200, body).fetchImpl)()).toEqual(body);
    const { updateAvailable: _dropped, ...missing } = onlineRunner;
    for (const bad of [
      { status: 'ok', refreshSeconds: 10, runners: [missing] },
      withUpdate(null),
      withUpdate('true'),
    ]) {
      expect(
        await runnersLoader(answering(200, bad).fetchImpl)(),
      ).toBeUndefined();
    }
  });

  it('reads the runners', async () => {
    const body = { status: 'ok', refreshSeconds: 10, runners: someRunners };
    const { fetchImpl, calls } = answering(200, body);
    expect(await runnersLoader(fetchImpl)()).toEqual(body);
    expect(calls).toEqual([{ path: '/api/runners', method: 'GET' }]);
  });

  it('reads an unreachable database', async () => {
    const { fetchImpl } = answering(503, {
      status: 'unreachable',
      refreshSeconds: 10,
    });
    expect(await runnersLoader(fetchImpl)()).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });
  });

  it.each([
    ['another status', answering(500, { error: 'Boom' }).fetchImpl],
    [
      'a malformed runner',
      answering(200, {
        status: 'ok',
        refreshSeconds: 10,
        runners: [{ ...quietRunner, agents: 'codex' }],
      }).fetchImpl,
    ],
    ['no answer', failing()],
  ])('gives nothing on %s', async (_case, fetchImpl) => {
    expect(await runnersLoader(fetchImpl)()).toBeUndefined();
  });
});

describe('runnerRemover', () => {
  it.each([204, 404])('counts %i as removed', async (status) => {
    const { fetchImpl, calls } = answering(
      status,
      status === 404 ? { error: 'Runner not found' } : undefined,
    );
    expect(await runnerRemover(fetchImpl)(2)).toEqual({ status: 'removed' });
    expect(calls).toEqual([{ path: '/api/runners/2', method: 'DELETE' }]);
  });

  it('gives the message of a 409', async () => {
    const { fetchImpl } = answering(409, { error: 'old-box is online' });
    expect(await runnerRemover(fetchImpl)(2)).toEqual({
      status: 'failed',
      message: 'old-box is online',
    });
  });

  it('says the database is unreachable on a 503', async () => {
    const { fetchImpl } = answering(503, {
      status: 'unreachable',
      refreshSeconds: 10,
    });
    expect(await runnerRemover(fetchImpl)(2)).toEqual({
      status: 'failed',
      message: DATABASE_UNREACHABLE,
    });
  });

  it('says the server could not be reached without an answer or a message', async () => {
    expect(await runnerRemover(failing())(2)).toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
    expect(await runnerRemover(answering(500).fetchImpl)(2)).toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
  });
});

describe('runners view', () => {
  it('counts the online runners and all of them', () => {
    expect(runnersSummary(someRunners)).toBe('2 online · 5 runners');
    expect(runnersSummary([quietRunner])).toBe('0 online · 1 runner');
    expect(runnersSummary([])).toBe('0 online · 0 runners');
  });

  it('reads the free slots, the busy ones and a runner idle while not responding', () => {
    const on = { online: true };
    expect(freeSlotsText({ ...on, busy: 1, slots: 3 })).toBe(
      '2 of 3 slots free',
    );
    expect(freeSlotsText({ ...on, busy: 0, slots: 1 })).toBe(
      '1 of 1 slot free',
    );
    expect(freeSlotsText({ ...on, busy: 2, slots: 2 })).toBe(
      'All 2 slots busy',
    );
    expect(freeSlotsText({ ...on, busy: 2, slots: 1 })).toBe(
      'Its only slot is busy',
    );
    expect(freeSlotsText({ ...on, busy: 0, slots: 0 })).toBeUndefined();
    const off = { online: false };
    expect(freeSlotsText({ ...off, busy: 0, slots: 1 })).toBe(
      '1 slot · idle while not responding',
    );
    expect(freeSlotsText({ ...off, busy: 0, slots: 3 })).toBe(
      '3 slots · idle while not responding',
    );
    expect(freeSlotsText({ ...off, busy: 1, slots: 3 })).toBe(
      '2 of 3 slots free',
    );
  });

  it("counts the slots in use over every runner, never above a runner's slots", () => {
    expect(
      runnersCapacity([
        { ...quietRunner, slots: 2, busy: 1 },
        { ...quietRunner, slots: 1, busy: 3 },
      ]),
    ).toEqual({ busy: 2, slots: 3 });
    expect(capacityText({ busy: 3, slots: 6 })).toBe('Slots in use · 3 of 6');
  });

  it('reads a running job for how long it ran, its pause, or its cancel', () => {
    const job = runningJob(41);
    expect(runningJobStatus(job, RUNNERS_NOW)).toEqual({
      text: '42 min',
      tone: undefined,
    });
    const paused = { ...job, pausedUntil: '2026-03-12T14:05:00Z' };
    expect(runningJobPhase(paused)).toBe('paused');
    expect(runningJobStatus(paused, RUNNERS_NOW).text).toMatch(
      /^Paused · Resumes 12 Mar, \d\d:\d\d$/,
    );
    expect(runningJobStatus(paused, RUNNERS_NOW).tone).toBe('warning');
    const cancelling = { ...paused, cancelRequested: true };
    expect(runningJobPhase(cancelling)).toBe('cancelling');
    expect(runningJobStatus(cancelling, RUNNERS_NOW)).toEqual({
      text: 'Cancelling…',
      tone: 'danger',
    });
  });

  it('names a running job as the Jobs page does and links its page', () => {
    expect(jobSubject(runningJob(41))).toBe('Build Sample feature 41 (#41)');
    expect(
      jobSubject(
        runningJob(44, {
          kind: 'changes',
          issue: { number: null, reference: 'ENG-12', title: null },
        }),
      ),
    ).toBe('Changes for ENG-12');
    expect(
      jobSubject(runningJob(45, { kind: 'changes', pullRequest: 57 })),
    ).toBe('Changes on #57 for Sample feature 45 (#45)');
    expect(
      jobSubject(runningJob(43, { kind: 'answer', issueKind: 'bug' })),
    ).toBe('Answer and fix Sample feature 43 (#43)');
    expect(jobSubject(runningJob(46, { kind: 'answer' }))).toBe(
      'Answer and build Sample feature 46 (#46)',
    );
    expect(runningJobHref(runningJob(41))).toBe('/jobs/41');
  });

  it('offers Remove only to a not-responding runner without a run', () => {
    expect(removable(quietRunner)).toBe(true);
    expect(removable({ ...quietRunner, busy: 1 })).toBe(false);
    expect(removable({ ...quietRunner, online: true })).toBe(false);
  });

  it('opens /runners under the welcome screen and links it after Jobs', () => {
    expect(opensUnderWelcome('/runners')).toBe(true);
    const labels = sectionLinks('/runners', 'shop', false).map(
      ({ label }) => label,
    );
    expect(labels.slice(-3)).toEqual(['Sessions', 'Jobs', 'Runners']);
    expect(
      sectionLinks('/runners', undefined, false).find(
        ({ label }) => label === 'Runners',
      ),
    ).toMatchObject({ href: '/runners', current: true, icon: 'runners' });
  });
});
