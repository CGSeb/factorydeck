import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostIssue, gitHostProject, project } from '../db/schema.ts';
import {
  FACTORY_WORKFLOW,
  writeFakeGitHostData,
} from '../demo/fake-git-host.ts';
import { fakeCollectionInProcess } from '../demo/fake-git-host-token.ts';
import { blockerHelpers } from '../test/blockers.ts';
import { T1, T2, addProject, ghIssue, remoteOfRoot } from '../test/git-host.ts';
import { githubData, outcomeContext } from '../test/outcome.ts';
import { collect } from './collect.ts';

const ctx = outcomeContext();
const { collectNow } = blockerHelpers(ctx);

function workflow(tracker: string): string {
  return [
    'version: 2',
    'repository:',
    '  git_host: github',
    FACTORY_WORKFLOW.trimEnd(),
    tracker,
    '',
  ].join('\n');
}

const LINEAR = [
  'tracker:',
  '  kind: Linear',
  '  team: " ENG "',
  '  project: Web app',
  '  label: factory',
  '  done: Done',
].join('\n');

async function stored() {
  const [row] = await ctx
    .db()
    .select({
      kind: gitHostProject.trackerKind,
      team: gitHostProject.trackerTeam,
      project: gitHostProject.trackerProject,
      label: gitHostProject.trackerLabel,
      done: gitHostProject.trackerDone,
    })
    .from(gitHostProject);
  return row;
}

const NONE = { kind: null, team: null, project: null, label: null, done: null };

describe('the tracker section of factory.yml', () => {
  it('is stored at each successful read, emptied when it goes, and kept when a read fails', async () => {
    const data = {
      ...githubData([ghIssue(1, T1)], []),
      remoteFactory: workflow(LINEAR),
    };
    const root = await addProject(ctx.db(), ctx.work(), 'app', data);
    await collectNow();
    expect(await stored()).toEqual({
      kind: 'linear',
      team: 'ENG',
      project: 'Web app',
      label: 'factory',
      done: 'Done',
    });

    await writeFakeGitHostData(root, { ...data, remoteFactory: workflow('') });
    await collectNow();
    expect(await stored()).toEqual(NONE);

    await writeFakeGitHostData(root, data);
    await collectNow();
    await writeFakeGitHostData(root, {
      ...data,
      remoteFactory: workflow('tracker:').replace(
        'git_host: github',
        'git_host: GitLab',
      ),
    });
    const result = await collect(ctx.db(), {
      ...fakeCollectionInProcess(),
      now: () => new Date(T2),
    });
    expect(result.failures).toHaveLength(1);
    expect(await stored()).toMatchObject({ kind: 'linear', team: 'ENG' });
  });

  it('stores nothing for an empty tracker section, without a collection error', async () => {
    await addProject(ctx.db(), ctx.work(), 'app', {
      ...githubData([ghIssue(1, T1)], []),
      remoteFactory: workflow('tracker:\n  kind: ""'),
    });
    await collectNow();
    expect(await stored()).toEqual(NONE);
  });
});

describe('a collection started before a tracker change', () => {
  it('saves nothing, then the next collection saves', async () => {
    const root = await addProject(ctx.db(), ctx.work(), 'app', {
      ...githubData([ghIssue(1, T1)], []),
      remoteFactory: workflow(LINEAR),
    });
    const remote = await remoteOfRoot(ctx.db(), root);
    const fake = fakeCollectionInProcess();
    let changed = false;
    const result = await collect(ctx.db(), {
      ...fake,
      readerCli: (target) => {
        const cli = fake.readerCli(target);
        return async (args) => {
          if (!changed) {
            changed = true;
            await ctx
              .db()
              .update(project)
              .set({ trackerChanges: sql`${project.trackerChanges} + 1` })
              .where(eq(project.remote, remote));
          }
          return cli(args);
        };
      },
      now: () => new Date(T2),
    });
    expect(changed).toBe(true);
    expect(result.failures).toEqual([]);
    expect(await ctx.db().select().from(gitHostIssue)).toEqual([]);
    expect(await ctx.db().select().from(gitHostProject)).toEqual([]);

    await collectNow();
    expect(await ctx.db().select().from(gitHostIssue)).toHaveLength(1);
    expect(await stored()).toMatchObject({ kind: 'linear' });
  });
});
