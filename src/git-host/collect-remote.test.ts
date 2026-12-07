import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import {
  gitHostIssue,
  gitHostMilestone,
  gitHostProject,
  project,
  rootRemote,
  session,
} from '../db/schema.ts';
import {
  FACTORY_WORKFLOW,
  writeFakeGitHostData,
} from '../demo/fake-git-host.ts';
import { fakeCollectionInProcess } from '../demo/fake-git-host-token.ts';
import { T1, addProject, calls, ghIssue, github } from '../test/git-host.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { type CollectResult, collect } from './collect.ts';
import { lookupMilestones, projectMilestones } from './issue-milestones.ts';
import { collectionStatus, issueDetail } from './query.ts';

let db: Database;
let close: () => Promise<void>;
let work: string;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  work = await realpath(await mkdtemp(join(tmpdir(), 'factorydeck-remote-')));
});

afterEach(async () => {
  await close();
  await rm(work, { recursive: true, force: true });
});

async function collectAll(): Promise<CollectResult> {
  return collect(db, fakeCollectionInProcess());
}

async function remoteOf(slug: string): Promise<string> {
  const [found] = await db
    .select({ remote: project.remote })
    .from(project)
    .where(eq(project.slug, slug));
  if (found === undefined) throw new Error(`No project ${slug}`);
  return found.remote;
}

async function cloneOf(app: string, name: string): Promise<string> {
  const clone = await addProject(db, work, name, github());
  await db
    .update(rootRemote)
    .set({ remote: await remoteOf(app) })
    .where(eq(rootRemote.root, clone));
  await db.delete(project).where(eq(project.slug, clone));
  return clone;
}

describe('git host data by remote', () => {
  it('stores the data of a root under its remote, read once for two roots of one remote', async () => {
    const app = await addProject(db, work, 'app', github());
    const clone = await cloneOf(app, 'clone');
    await db
      .update(session)
      .set({ lastAt: new Date('2026-03-04T10:00:00Z') })
      .where(eq(session.project, clone));

    const result = await collectAll();

    expect(result).toMatchObject({ projects: 1, failures: [] });
    expect((await calls(app)).length).toBeGreaterThan(0);
    expect(await calls(clone)).toEqual([]);
    expect(
      (await db.select({ remote: gitHostProject.remote }).from(gitHostProject))
        .map((row) => row.remote)
        .sort(),
    ).toEqual([await remoteOf(app)]);
    expect(
      new Set(
        (
          await db.select({ remote: gitHostIssue.remote }).from(gitHostIssue)
        ).map((row) => row.remote),
      ),
    ).toEqual(new Set([await remoteOf(app)]));
    expect((await issueDetail(db, app, '1'))?.title).toBe('Issue 1');
  });

  it("drops a failure line once the project's remote changes", async () => {
    const app = await addProject(db, work, 'app', github());
    await writeFakeGitHostData(app, { ...github(), fail: 'HTTP 401' });
    await collectAll();
    expect((await collectionStatus(db)).failures).toMatchObject([
      { project: app, reason: 'HTTP 401' },
    ]);

    const moved = 'github.com/example-org/moved';
    await db
      .update(project)
      .set({ remote: moved })
      .where(eq(project.slug, app));

    expect((await collectionStatus(db)).failures).toEqual([]);
  });

  it('collects a project with no session and no local checkout', async () => {
    const app = await addProject(db, work, 'app', {
      ...github(),
      remoteFactory: `version: 2\nrepository:\n  git_host: github\n${FACTORY_WORKFLOW}`,
    });
    await rm(join(app, 'docs'), { recursive: true, force: true });
    await db.delete(session);
    await db.delete(rootRemote);

    expect(await collectAll()).toMatchObject({ projects: 1, failures: [] });
    expect((await issueDetail(db, app, '1'))?.title).toBe('Issue 1');
  });

  it('follows a changed remote: the new remote is read in full at the next run', async () => {
    const app = await addProject(db, work, 'app', github());
    await collectAll();
    const moved = 'github.com/example-org/moved';
    await db
      .update(project)
      .set({ remote: moved })
      .where(eq(project.slug, app));
    await writeFakeGitHostData(app, {
      ...github(),
      repository: 'example-org/moved',
      issues: [ghIssue(7, T1)],
      requests: [],
      log: join(app, 'calls.log'),
    });
    await rm(join(app, 'calls.log'));

    expect(await collectAll()).toMatchObject({ projects: 1, issues: 1 });
    expect(await issueDetail(db, app, '1')).toBeNull();
    expect((await issueDetail(db, app, '7'))?.title).toBe('Issue 7');
    const [first] = await calls(app);
    expect(first?.args).toContain('example-org/moved');
    expect(first?.args).toContain('sort:updated-asc');
  });

  it('follows a changed remote with the milestones: the old ones stay under the old remote, the new remote reads its own', async () => {
    const app = await addProject(db, work, 'app', {
      ...github({ issues: [ghIssue(1, T1, { milestone: { number: 1 } })] }),
      milestones: [{ number: 1, title: 'Old 1.0', state: 'open' }],
    });
    await collectAll();
    const [before] = await db
      .select({ remote: gitHostMilestone.remote })
      .from(gitHostMilestone);
    const moved = 'github.com/example-org/moved';
    await db
      .update(project)
      .set({ remote: moved })
      .where(eq(project.slug, app));
    expect(await projectMilestones(db, app)).toEqual([]);
    await writeFakeGitHostData(app, {
      ...github(),
      repository: 'example-org/moved',
      issues: [ghIssue(7, T1, { milestone: { number: 4 } })],
      requests: [],
      milestones: [{ number: 4, title: 'New 2.0', state: 'closed' }],
    });

    expect(await collectAll()).toMatchObject({ projects: 1, failures: [] });
    expect(await projectMilestones(db, app)).toEqual([
      { title: 'New 2.0', state: 'closed', dueOn: null },
    ]);
    const lookup = await lookupMilestones(db, [
      { project: app, reference: '7' },
    ]);
    expect(lookup({ project: app, reference: '7' })?.title).toBe('New 2.0');
    const rows = await db
      .select({
        remote: gitHostMilestone.remote,
        title: gitHostMilestone.title,
      })
      .from(gitHostMilestone)
      .orderBy(gitHostMilestone.title);
    expect(rows).toEqual([
      { remote: moved, title: 'New 2.0' },
      { remote: before?.remote, title: 'Old 1.0' },
    ]);
  });

  it('writes nothing for a project whose remote changes during the run', async () => {
    const app = await addProject(db, work, 'app', github());
    const fake = fakeCollectionInProcess();
    const result = await collect(db, {
      ...fake,
      runHostCli: async (call) => {
        await db
          .update(project)
          .set({ remote: 'github.com/example-org/moved' })
          .where(eq(project.slug, app));
        return fake.runHostCli(call);
      },
    });

    expect(result.failures).toEqual([]);
    expect(await db.select().from(gitHostIssue)).toEqual([]);
    expect(await db.select().from(gitHostProject)).toEqual([]);
  });

  it('writes nothing for a project removed during the run', async () => {
    const app = await addProject(db, work, 'app', github());
    const fake = fakeCollectionInProcess();
    await collect(db, {
      ...fake,
      runHostCli: async (call) => {
        await db.delete(project).where(eq(project.slug, app));
        return fake.runHostCli(call);
      },
    });

    expect(await db.select().from(gitHostIssue)).toEqual([]);
    expect(await db.select().from(gitHostProject)).toEqual([]);
  });
});
