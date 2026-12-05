import { describe, expect, it } from 'vitest';
import {
  ANSWER,
  ANSWER_BUG,
  ANSWER_FEATURE,
  BUILD,
  CHANGES,
  CHANGES_BUG,
  CHANGES_FEATURE,
  FIX,
  type KindRun,
  URL_12,
  promptOf,
  withoutIssueKind,
} from './test/job-kind-fixtures.ts';
import {
  RUN,
  claims,
  completeKey,
  completed,
  eventsKey,
  fakeClaude,
  jobTest,
  makeRemote,
  start,
  stop,
  text,
} from './test/job-fixtures.ts';
import { WARNING } from './test/runner-fixtures.ts';

const t = jobTest();

describe('factorydeck runner start: the prompt of each kind of job', () => {
  it.each([
    ['build, a feature', { kind: 'build', issueKind: 'feature' }, BUILD],
    ['build, a bug', { kind: 'build', issueKind: 'bug' }, BUILD],
    ['fix, a bug', { kind: 'fix', issueKind: 'bug' }, FIX],
    ['fix, no issue kind', { kind: 'fix', issueKind: null }, FIX],
    ['answer, a feature', { ...ANSWER, issueKind: 'feature' }, ANSWER_FEATURE],
    ['answer, a bug', { ...ANSWER, issueKind: 'bug' }, ANSWER_BUG],
    ['answer, issue kind null', { ...ANSWER, issueKind: null }, ANSWER_FEATURE],
    [
      'answer, another issue kind',
      { ...ANSWER, issueKind: 'Bug' },
      ANSWER_FEATURE,
    ],
    [
      'changes, a feature',
      { ...CHANGES, issueKind: 'feature' },
      CHANGES_FEATURE,
    ],
    ['changes, a bug', { ...CHANGES, issueKind: 'bug' }, CHANGES_BUG],
    [
      'changes, issue kind null',
      { ...CHANGES, issueKind: null },
      CHANGES_FEATURE,
    ],
  ])('gives Claude Code the prompt of %s', async (_, fields, prompt) => {
    expect(await promptOf(t, { ...RUN, ...fields })).toBe(prompt);
  });

  it.each([
    ['answer', ANSWER, ANSWER_FEATURE],
    ['changes', CHANGES, CHANGES_FEATURE],
  ])(
    'takes the wording for a feature when issueKind is missing (%s)',
    async (_, fields, prompt) => {
      expect(await promptOf(t, withoutIssueKind(fields))).toBe(prompt);
    },
  );

  it('gives Codex the same prompts', async () => {
    expect(
      await promptOf(
        t,
        { ...RUN, ...CHANGES, issueKind: 'bug', agent: 'codex' },
        'codex',
      ),
    ).toBe(CHANGES_BUG);
  });

  it('runs a claim answer without kind as build', async () => {
    expect(await promptOf(t, withoutIssueKind({}))).toBe(BUILD);
    const ran = await stop(t);
    expect(ran.stdout.filter((out) => out.startsWith('#'))).toEqual([
      '#12 widgets (build): started',
      '#12 widgets (build): succeeded',
    ]);
  });

  it.each([
    [
      'build',
      { kind: 'build', commentUrl: 'http://elsewhere', pullRequest: 0 },
      BUILD,
    ],
    ['fix', { kind: 'fix', commentUrl: 42, pullRequest: 'x' }, FIX],
    [
      'answer',
      { ...ANSWER, issueKind: 'feature', pullRequest: -1 },
      ANSWER_FEATURE,
    ],
  ])('ignores the fields a %s job does not use', async (_, fields, prompt) => {
    expect(await promptOf(t, { ...RUN, ...fields } as KindRun)).toBe(prompt);
  });

  it.each([
    ['host', 'https://GIT.Example.test/acme/widgets/pull/34#r1'],
    ['path', 'https://git.example.test/Acme/Widgets/pull/34#r1'],
  ])(
    'accepts a comment URL whose %s differs only in letter case',
    async (_, commentUrl) => {
      expect(
        await promptOf(t, {
          ...RUN,
          ...ANSWER,
          commentUrl,
          issueKind: 'feature',
        }),
      ).toBe(ANSWER_FEATURE.replace(URL_12, commentUrl));
    },
  );
});

describe('factorydeck runner start: the lines of a job', () => {
  it('names the kind on its start, end and events-refused lines', async () => {
    await makeRemote(t);
    await fakeClaude(t, `${text('Working')}\nexit 0`);
    const run: KindRun = { ...RUN, ...ANSWER, issueKind: 'bug' };
    claims(t, [run]);
    t.server.route(eventsKey(), () => ({
      status: 400,
      body: { error: 'Invalid event' },
    }));
    t.server.route(completeKey(), () => ({ status: 200, body: {} }));
    void start(t);
    await completed(t);
    const ran = await stop(t);
    expect(ran.stdout.filter((out) => out.startsWith('#'))).toEqual([
      '#12 widgets (answer): started',
      '#12 widgets (answer): succeeded',
    ]);
    expect(ran.stderr).toEqual([
      WARNING,
      '#12 widgets (answer): events refused: Invalid event',
    ]);
  });
});
