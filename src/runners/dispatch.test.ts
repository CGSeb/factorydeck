import { describe, expect, it } from 'vitest';
import { defaultGitHostToken } from '../db/schema.ts';
import { BUG, dispatchTest, minutes } from '../test/dispatch.ts';
import { REMOTE_CHANGED } from './job-types.ts';
import { dispatchAll, dispatchProject } from './dispatch.ts';

const t = dispatchTest();

async function queuedIssues(): Promise<number[]> {
  return (await t.jobs())
    .filter((row) => row.auto && row.state === 'queued')
    .map((row) => Number(row.issueRef));
}

async function dispatch(): Promise<number[]> {
  await dispatchProject(t.db, t.projectId, minutes(100));
  return queuedIssues();
}

describe('the candidates of an automatic dispatch', () => {
  it('queues a ready feature as an automatic build with the project agent and labels', async () => {
    await t.issue(1);
    expect(await dispatchProject(t.db, t.projectId, minutes(100))).toBe(1);
    const [row] = await t.jobs();
    expect(row).toMatchObject({
      issueRef: '1',
      kind: 'build',
      auto: true,
      createdBy: null,
      state: 'queued',
      agent: 'codex',
      runsOn: ['linux'],
      createdAt: minutes(100),
      queuedAt: minutes(100),
    });
  });

  it('queues a ready bug as an automatic fix', async () => {
    await t.issue(1, { labels: ['ready', BUG] });
    await dispatch();
    expect((await t.jobs())[0]).toMatchObject({ kind: 'fix', auto: true });
  });

  it('uses the default agent when the project names none', async () => {
    await t.setHost({ agent: null });
    await t.issue(1);
    await dispatch();
    expect((await t.jobs())[0]?.agent).toBe('claude-code');
  });

  it('takes only features with auto_build and only bugs with auto_fix', async () => {
    await t.issue(1);
    await t.issue(2, { labels: ['ready', BUG] });
    await t.setProject({ autoFix: false });
    expect(await dispatch()).toEqual([1]);
    await t.setProject({ autoBuild: false, autoFix: true });
    expect(await dispatch()).toEqual([1, 2]);
  });

  it('queues nothing when both settings are off', async () => {
    await t.issue(1);
    await t.setProject({ autoBuild: false, autoFix: false });
    expect(await dispatch()).toEqual([]);
  });

  it('skips an issue that is not ready, closed, or has an open job', async () => {
    await t.issue(1, { labels: ['working'] });
    await t.issue(2, { labels: [] });
    await t.issue(3, { state: 'closed' });
    await t.issue(4);
    await t.addJob({ issueNumber: 4, state: 'running' });
    await t.issue(5);
    await t.issue(6);
    await t.request(10, [6], 'merged');
    expect(await dispatch()).toEqual([5]);
  });

  it('skips an issue waiting on an open or unknown blocker, not on a closed or merged one', async () => {
    await t.issue(1, { blockedBy: [2] });
    await t.issue(2, { labels: ['working'] });
    await t.issue(3, { blockedBy: [99] });
    await t.issue(4, { blockedBy: [5, 6] });
    await t.issue(5, { state: 'closed', labels: [] });
    await t.issue(6, { labels: [] });
    await t.request(10, [6], 'merged');
    expect(await dispatch()).toEqual([4]);
  });

  it('treats a key-reference blocker as a number one: waits on an open or uncollected key, not on a done one', async () => {
    await t.issue(1, { blockedBy: ['ENG-2'] });
    await t.issue('ENG-2', { labels: ['working'] });
    await t.issue(3, { blockedBy: ['ENG-99'] });
    await t.issue(4, { blockedBy: ['ENG-5'] });
    await t.issue('ENG-5', { state: 'closed', labels: [] });
    await t.issue(6, { blockedBy: ['ENG-7'] });
    await t.issue('ENG-7', { labels: [] });
    expect(await dispatch()).toEqual([4]);
  });
});

describe('the milestone of an automatic dispatch', () => {
  it('takes only features whose stored milestone has exactly that title, bugs whatever their milestone', async () => {
    await t.milestone(1, '2.3');
    await t.milestone(2, '2.3', 'closed');
    await t.milestone(3, '2.3 ');
    await t.milestone(4, 'v2.3');
    await t.issue(1, { milestone: 1 });
    await t.issue(2, { milestone: 2 });
    await t.issue(3, { milestone: 3 });
    await t.issue(4, { milestone: 4 });
    await t.issue(5);
    await t.issue(6, { milestone: 77 });
    await t.issue(7, { labels: ['ready', BUG] });
    await t.setProject({ autoMilestone: '2.3' });
    expect(await dispatch()).toEqual([1, 2, 7]);
  });

  it('keeps the letter case', async () => {
    await t.milestone(1, 'Beta');
    await t.issue(1, { milestone: 1 });
    await t.setProject({ autoMilestone: 'beta' });
    expect(await dispatch()).toEqual([]);
  });

  it('dispatches only bugs when the milestone is no longer collected', async () => {
    await t.issue(1, { milestone: 1 });
    await t.issue(2, { labels: ['ready', BUG], milestone: 1 });
    await t.setProject({ autoMilestone: 'Gone' });
    expect(await dispatch()).toEqual([2]);
  });
});

describe('the projects an automatic dispatch skips', () => {
  it('skips a project whose last collection failed until it is collected again', async () => {
    await t.issue(1);
    await t.setHost({ error: 'Bad credentials' });
    expect(await dispatch()).toEqual([]);
    await t.setHost({ error: null });
    expect(await dispatch()).toEqual([1]);
  });

  it('skips a project without a token, even with stored data, until a token is set', async () => {
    await t.issue(1);
    await t.setProject({ tokenCiphertext: null });
    expect(await dispatch()).toEqual([]);
    await t.setProject({ tokenCiphertext: 'stored-token-ciphertext' });
    expect(await dispatch()).toEqual([1]);
  });

  it('dispatches a github.com project without its own token while the default token of github.com is stored', async () => {
    await t.issue(1);
    await t.setProject({ tokenCiphertext: null });
    await t.db
      .insert(defaultGitHostToken)
      .values({ host: 'gitlab.com', tokenCiphertext: 'stored-default' });
    expect(await dispatch()).toEqual([]);
    await t.db
      .insert(defaultGitHostToken)
      .values({ host: 'github.com', tokenCiphertext: 'stored-default' });
    expect(await dispatch()).toEqual([1]);
  });

  it('skips a project whose default token was removed', async () => {
    await t.issue(1);
    await t.setProject({ tokenCiphertext: null });
    await t.db
      .insert(defaultGitHostToken)
      .values({ host: 'github.com', tokenCiphertext: null, removals: 1 });
    expect(await dispatch()).toEqual([]);
  });

  it('skips a project never collected successfully', async () => {
    await t.issue(1);
    await t.setHost({ syncedFrom: null });
    expect(await dispatch()).toEqual([]);
  });

  it('skips a project with no git host data at all', async () => {
    await t.issue(1);
    await t.setProject({ remote: 'github.com/example-org/new-shop' });
    expect(await dispatch()).toEqual([]);
  });

  it('dispatches every automated project from dispatchAll', async () => {
    await t.issue(1);
    await dispatchAll(t.db, () => minutes(100));
    expect(await queuedIssues()).toEqual([1]);
  });
});

describe('the not-again rule of an automatic dispatch', () => {
  const readyAt = (at: Date) => ({
    ready: [
      { added: true, at: minutes(-50).toISOString() },
      { added: false, at: minutes(-40).toISOString() },
      { added: true, at: at.toISOString() },
    ],
  });

  it('skips an issue whose job failed after it entered Ready', async () => {
    await t.issue(1, readyAt(minutes(10)));
    await t.addJob({
      issueNumber: 1,
      state: 'failed',
      finishedAt: minutes(20),
    });
    expect(await dispatch()).toEqual([]);
  });

  it("skips an issue after a person's job, of any kind", async () => {
    await t.issue(1, readyAt(minutes(10)));
    await t.addJob({
      issueNumber: 1,
      state: 'succeeded',
      kind: 'answer',
      commentUrl: 'https://example.test/c/1',
      finishedAt: minutes(20),
    });
    expect(await dispatch()).toEqual([]);
  });

  it('counts a cancel by a person, also one whose account is gone', async () => {
    await t.issue(1, readyAt(minutes(10)));
    await t.issue(2, readyAt(minutes(10)));
    await t.addJob({
      issueNumber: 1,
      state: 'cancelled',
      cancelRequestedAt: minutes(15),
      cancelRequestedBy: t.personId,
      finishedAt: minutes(20),
    });
    await t.addJob({
      issueNumber: 2,
      state: 'cancelled',
      cancelRequestedAt: minutes(15),
      finishedAt: minutes(20),
    });
    expect(await dispatch()).toEqual([]);
  });

  it('ignores a job cancelled by the system', async () => {
    await t.issue(1, readyAt(minutes(10)));
    await t.issue(2, readyAt(minutes(10)));
    await t.addJob({
      issueNumber: 1,
      state: 'cancelled',
      cancelRequestedAt: minutes(15),
      cancelReason: REMOTE_CHANGED,
      finishedAt: minutes(20),
    });
    await t.addJob({
      issueNumber: 2,
      state: 'cancelled',
      failure: REMOTE_CHANGED,
      finishedAt: minutes(20),
    });
    expect(await dispatch()).toEqual([1, 2]);
  });

  it('counts a job cancelled on the runner itself', async () => {
    await t.issue(1, readyAt(minutes(10)));
    await t.addJob({
      issueNumber: 1,
      state: 'cancelled',
      failure: 'Cancelled on the runner',
      finishedAt: minutes(20),
    });
    expect(await dispatch()).toEqual([]);
  });

  it('counts the creation as entering Ready when no addition is stored', async () => {
    await t.issue(1, { createdAt: minutes(30) });
    await t.issue(2, { createdAt: minutes(30) });
    await t.addJob({
      issueNumber: 1,
      state: 'failed',
      finishedAt: minutes(31),
    });
    await t.addJob({
      issueNumber: 2,
      state: 'failed',
      finishedAt: minutes(29),
    });
    expect(await dispatch()).toEqual([2]);
  });

  it('takes an issue whose job ended exactly when it entered Ready', async () => {
    await t.issue(1, readyAt(minutes(10)));
    await t.addJob({
      issueNumber: 1,
      state: 'failed',
      finishedAt: minutes(10),
    });
    expect(await dispatch()).toEqual([1]);
  });

  it('takes the issue back once its ready label is added again after the job ended', async () => {
    await t.issue(1, readyAt(minutes(30)));
    await t.issue(2, readyAt(minutes(15)));
    await t.addJob({
      issueNumber: 1,
      state: 'failed',
      finishedAt: minutes(20),
    });
    await t.addJob({
      issueNumber: 2,
      state: 'failed',
      finishedAt: minutes(20),
    });
    expect(await dispatch()).toEqual([1]);
  });

  it('reads the latest of several jobs', async () => {
    await t.issue(1, readyAt(minutes(30)));
    await t.addJob({
      issueNumber: 1,
      state: 'failed',
      finishedAt: minutes(20),
    });
    await t.addJob({
      issueNumber: 1,
      state: 'failed',
      finishedAt: minutes(40),
    });
    expect(await dispatch()).toEqual([]);
  });
});
