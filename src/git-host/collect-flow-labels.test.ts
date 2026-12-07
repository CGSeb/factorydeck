import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { fakeGitHostToken } from '../demo/fake-git-host.ts';
import { fakeCollectionInProcess } from '../demo/fake-git-host-token.ts';
import {
  ISSUES,
  REVIEW,
  deleteOf,
  labelsOf as storedLabels,
  recorder,
  refused,
  storedIssue,
  twoMerged,
} from '../test/flow-labels.ts';
import {
  T0,
  T1,
  addProject,
  ghRequest,
  remoteOfRoot,
} from '../test/git-host.ts';
import {
  type Row,
  closed,
  githubData,
  labelled,
  merged,
} from '../test/outcome.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { type CollectOptions, collect } from './collect.ts';
import { issueDetail } from './query.ts';

const AT_T0 = new Date(T0).toISOString();
const CANNOT_WRITE = "Token cannot write to this repository's issues";

function labeled(name: string, createdAt: string, added = true): Row {
  return {
    __typename: added ? 'LabeledEvent' : 'UnlabeledEvent',
    createdAt,
    label: { name },
  };
}

let db: Database;
let close: () => Promise<void>;
let work: string;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  work = await realpath(await mkdtemp(join(tmpdir(), 'factorydeck-flow-')));
});

afterEach(async () => {
  await close();
  await rm(work, { recursive: true, force: true });
});

function collectAll(options: Partial<CollectOptions> = {}) {
  return collect(db, { ...fakeCollectionInProcess(), ...options });
}

function labelsOf(root: string, number: number): Promise<string[]> {
  return storedLabels(db, root, number);
}

describe('flow labels of merged issues', () => {
  it('removes them on the git host and from the stored labels, keeping the other labels and issues', async () => {
    const root = await addProject(
      db,
      work,
      'app',
      githubData(
        [
          closed(1, 'spec', 'Agent:Review', 'bug', 'agent:needs-spec'),
          closed(2, 'spec', 'agent:review'),
          labelled(3, 'spec', 'agent:review'),
          labelled(4, 'agent:ready'),
        ],
        [
          merged(20, [1]),
          ghRequest(21, [2], [], { state: 'CLOSED', closedAt: T1 }),
          merged(22, [3]),
        ],
        {
          labelEvents: {
            '1': [
              labeled('agent:ready', T0),
              labeled('agent:ready', T0, false),
              labeled('agent:needs-spec', T0),
            ],
          },
        },
      ),
    );
    const { calls, issueCli } = recorder();

    const result = await collectAll({ issueCli });

    expect(result).toMatchObject({ projects: 1, failures: [] });
    expect(result.flowLabelFailures).toEqual([]);
    expect(calls).toEqual([
      deleteOf(1, 'Agent%3AReview'),
      deleteOf(1, 'agent%3Aneeds-spec'),
    ]);
    const stored = await storedIssue(db, root, 1);
    expect(stored.labels).toEqual([
      { name: 'spec', color: '#ededed' },
      { name: 'bug', color: '#ededed' },
    ]);
    expect(stored.updatedAt).toEqual(new Date(T1));
    expect(stored.needsSpec).toEqual([{ added: true, at: AT_T0 }]);
    expect(stored.ready).toEqual([
      { added: true, at: AT_T0 },
      { added: false, at: AT_T0 },
    ]);
    expect(
      (await issueDetail(db, root, '1'))?.labels.map((label) => label.name),
    ).toEqual(['bug', 'spec']);
    expect(await labelsOf(root, 2)).toEqual(['spec', 'agent:review']);
    expect(await labelsOf(root, 3)).toEqual(['spec', 'agent:review']);
    expect(await labelsOf(root, 4)).toEqual(['agent:ready']);
  });

  it('runs the removals with the token and host of the collection', async () => {
    const root = await addProject(db, work, 'app', twoMerged());
    const { targets, issueCli } = recorder();

    await collectAll({ issueCli });

    const host = (await remoteOfRoot(db, root)).split('/')[0];
    expect(targets).toEqual([
      { gitHost: 'github', host, token: fakeGitHostToken(root) },
    ]);
  });

  it('counts a label already gone (404) as removed', async () => {
    const root = await addProject(db, work, 'app', twoMerged());
    const { issueCli } = recorder({
      [`${ISSUES}/2/labels/${REVIEW}`]: refused(404),
    });

    const result = await collectAll({ issueCli });

    expect(result.flowLabelFailures).toEqual([]);
    expect(await labelsOf(root, 1)).toEqual(['spec']);
    expect(await labelsOf(root, 2)).toEqual(['spec']);
  });

  it('stops the project at a 403 while the collection still succeeds, storing nothing and logging one line', async () => {
    const root = await addProject(db, work, 'app', twoMerged());
    const { calls, issueCli } = recorder({
      [`${ISSUES}/2/labels/${REVIEW}`]: refused(403),
    });

    const result = await collectAll({ issueCli });

    expect(result).toMatchObject({ projects: 1, issues: 2, failures: [] });
    expect(result.flowLabelFailures).toEqual([
      `Could not remove flow labels of ${root}: ${CANNOT_WRITE}`,
    ]);
    expect(calls).toEqual([deleteOf(2)]);
    expect(await labelsOf(root, 1)).toEqual(['spec', 'agent:review']);
    expect(await labelsOf(root, 2)).toEqual(['spec', 'agent:review']);
  });

  it.each([
    ['a 401', refused(401), /: Bad token$/],
    [
      'a timeout',
      {
        ok: false,
        failure: 'unreachable',
        status: undefined,
        message: '',
        timedOut: true,
      } as const,
      /: Could not reach /,
    ],
  ])('stops the project at %s', async (_case, answer, message) => {
    const root = await addProject(db, work, 'app', twoMerged());
    const { calls, issueCli } = recorder({
      [`${ISSUES}/2/labels/${REVIEW}`]: answer,
    });

    const result = await collectAll({ issueCli });

    expect(calls).toEqual([deleteOf(2)]);
    expect(result.flowLabelFailures).toEqual([
      expect.stringContaining(`Could not remove flow labels of ${root}: `),
    ]);
    expect(result.flowLabelFailures[0]).toMatch(message);
    expect(await labelsOf(root, 2)).toEqual(['spec', 'agent:review']);
  });

  it('goes on with the next issue after another failure, logging the first one', async () => {
    const root = await addProject(db, work, 'app', twoMerged());
    const { calls, issueCli } = recorder({
      [`${ISSUES}/2/labels/${REVIEW}`]: refused(500),
    });

    const result = await collectAll({ issueCli });

    expect(calls).toEqual([deleteOf(2), deleteOf(1)]);
    expect(result.flowLabelFailures).toEqual([
      `Could not remove flow labels of ${root}: gh: Error (HTTP 500)`,
    ]);
    expect(await labelsOf(root, 1)).toEqual(['spec']);
    expect(await labelsOf(root, 2)).toEqual(['spec', 'agent:review']);
  });

  it('tries a refused removal again at the next collection', async () => {
    const root = await addProject(db, work, 'app', twoMerged());
    await collectAll({
      issueCli: recorder({ [`${ISSUES}/2/labels/${REVIEW}`]: refused(403) })
        .issueCli,
    });
    const { calls, issueCli } = recorder();

    await collectAll({ issueCli });

    expect(calls).toEqual([deleteOf(2), deleteOf(1)]);
    expect(await labelsOf(root, 2)).toEqual(['spec']);
  });

  it('keeps the token out of the logged line', async () => {
    const root = await addProject(db, work, 'app', twoMerged());
    const token = fakeGitHostToken(root);
    const { issueCli } = recorder({
      [`${ISSUES}/2/labels/${REVIEW}`]: {
        ok: false,
        failure: 'unreachable',
        status: 500,
        message: `failed with ${token} (HTTP 500)`,
      },
    });

    const result = await collectAll({ issueCli });

    expect(result.flowLabelFailures).toEqual([
      `Could not remove flow labels of ${root}: failed with *** (HTTP 500)`,
    ]);
  });
});
