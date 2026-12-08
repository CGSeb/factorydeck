import { describe, expect, it } from 'vitest';
import {
  INCOMPLETE_JOB,
  type JobOrder,
  type Task,
  isSafeCommentUrl,
  jobReference,
  promptFor,
  taskOf,
} from './runner/job-kinds.ts';
import {
  ANSWER_BUG,
  ANSWER_FEATURE,
  BUILD,
  CHANGES_BUG,
  CHANGES_FEATURE,
  FIX,
  URL_12,
} from './test/job-kind-fixtures.ts';

const REMOTE = 'git.example.test/acme/widgets';
const LINEAR = { kind: 'linear', site: 'example', team: 'ENG' };
const TICKET = 'https://linear.app/example/issue/ENG-123';

function promptOf(order: Omit<JobOrder, 'remote'>): string {
  const read = taskOf({ ...order, remote: REMOTE });
  if (read.status !== 'ok') throw new Error(read.failure);
  return promptFor(read.task);
}

function failureOf(order: Omit<JobOrder, 'remote'>): string | undefined {
  const read = taskOf({ ...order, remote: REMOTE });
  return read.status === 'failed' ? read.failure : undefined;
}

describe('the reference of a job', () => {
  it.each([
    [{ reference: 'ENG-123', issue: 12 }, 'ENG-123'],
    [{ reference: '12' }, '12'],
    [{ issue: 12 }, '12'],
    [{ reference: null, issue: 12 }, '12'],
    [{ reference: 'eng-123', issue: 12 }, undefined],
    [{ reference: 'ENG-0' }, undefined],
    [{ reference: 12 }, undefined],
    [{ issue: 0 }, undefined],
    [{ issue: '12' }, undefined],
    [{}, undefined],
  ])('reads %j as %s', (order, expected) => {
    expect(jobReference(order)).toBe(expected);
  });

  it.each([
    [{ kind: 'build' }],
    [{ kind: 'build', reference: 'ENG 1' }],
    [{ kind: 'build', reference: 'ENG-1', tracker: { kind: 'linear' } }],
    [{ kind: 'build', reference: 'ENG-1', tracker: 'linear' }],
    [{ kind: 'build', reference: 'ENG-1', tracker: { ...LINEAR, site: '' } }],
  ])('fails %j as incomplete', (order) => {
    expect(failureOf(order)).toBe(INCOMPLETE_JOB);
  });
});

describe('the prompts of a git host job', () => {
  it.each([
    ['build', { kind: 'build' }, BUILD],
    ['fix', { kind: 'fix', issueKind: 'bug' }, FIX],
    ['answer', { kind: 'answer', commentUrl: URL_12 }, ANSWER_FEATURE],
    [
      'answer on a bug',
      { kind: 'answer', commentUrl: URL_12, issueKind: 'bug' },
      ANSWER_BUG,
    ],
    [
      'changes',
      { kind: 'changes', commentUrl: URL_12, pullRequest: 34 },
      CHANGES_FEATURE,
    ],
    [
      'changes on a bug',
      {
        kind: 'changes',
        commentUrl: URL_12,
        pullRequest: 34,
        issueKind: 'bug',
      },
      CHANGES_BUG,
    ],
  ])(
    'keeps the %s prompt as it is, from reference or issue',
    (_, order, text) => {
      expect(promptOf({ ...order, reference: '12', tracker: null })).toBe(text);
      expect(promptOf({ ...order, issue: 12 })).toBe(text);
    },
  );
});

describe('the prompts of a Linear job', () => {
  it('names the ticket by its key in a build and a fix', () => {
    const build = promptOf({
      kind: 'build',
      reference: 'ENG-123',
      tracker: LINEAR,
    });
    expect(build).toBe(BUILD.replaceAll('#12', 'ENG-123'));
    expect(
      build.startsWith('Build issue ENG-123 with the build-feature skill'),
    ).toBe(true);
    expect(
      promptOf({
        kind: 'fix',
        reference: 'ENG-123',
        tracker: LINEAR,
        issueKind: 'bug',
      }),
    ).toBe(FIX.replaceAll('#12', 'ENG-123'));
  });

  it.each([
    ['a feature', 'feature', ANSWER_FEATURE],
    ['a bug', 'bug', ANSWER_BUG],
  ])('names states in the answer prompt of %s', (_, issueKind, text) => {
    const prompt = promptOf({
      kind: 'answer',
      reference: 'ENG-123',
      tracker: LINEAR,
      commentUrl: TICKET,
      issueKind,
    });
    expect(prompt).toContain(
      'If issue ENG-123 is still in the needs-spec state, move it from the needs-spec state to the ready state.',
    );
    expect(prompt).toContain(
      ', move the issue from the ready state to the needs-spec state, hand the issue',
    );
    expect(prompt).toBe(
      text
        .replace(
          'If issue #12 still has the needs-spec label, move its labels from the needs-spec label to the ready label.',
          'If issue ENG-123 is still in the needs-spec state, move it from the needs-spec state to the ready state.',
        )
        .replace(
          "move the issue's labels from the ready label to the needs-spec label",
          'move the issue from the ready state to the needs-spec state',
        )
        .replaceAll('#12', 'ENG-123')
        .replace(URL_12, TICKET),
    );
  });

  it.each([
    ['a feature', 'feature', CHANGES_FEATURE],
    ['a bug', 'bug', CHANGES_BUG],
  ])('names states in the changes prompt of %s', (_, issueKind, text) => {
    const prompt = promptOf({
      kind: 'changes',
      reference: 'ENG-123',
      tracker: LINEAR,
      commentUrl: URL_12,
      pullRequest: 34,
      issueKind,
    });
    expect(prompt).toContain(
      'move issue ENG-123 from the review state to the working state',
    );
    expect(prompt).toBe(
      text
        .replace(
          'move the labels of issue #12 from the review label to the working label',
          'move issue ENG-123 from the review state to the working state',
        )
        .replaceAll('issue #12', 'issue ENG-123'),
    );
  });
});

describe('the comment link of a Linear job', () => {
  const answer = (commentUrl: unknown, tracker: unknown = LINEAR) =>
    failureOf({ kind: 'answer', reference: 'ENG-123', tracker, commentUrl });

  it.each([
    TICKET,
    `${TICKET}/export-csv`,
    `${TICKET}/export-csv#comment-1a2b`,
    `${TICKET}?view=1#comment-1`,
    'https://LINEAR.app/example/issue/ENG-123/slug',
  ])('accepts %s on an answer job', (url) => {
    expect(answer(url)).toBeUndefined();
  });

  it.each([
    ['another site', 'https://linear.app/other/issue/ENG-123'],
    ['a site in another case', 'https://linear.app/Example/issue/ENG-123'],
    ['another reference', 'https://linear.app/example/issue/ENG-12'],
    ['a longer reference', 'https://linear.app/example/issue/ENG-1234'],
    ['a reference in another case', 'https://linear.app/example/issue/eng-123'],
    ['http', 'http://linear.app/example/issue/ENG-123'],
    ['another host', 'https://linear.app.example.test/example/issue/ENG-123'],
    ['a port', 'https://linear.app:8443/example/issue/ENG-123'],
    ['a user', 'https://me@linear.app/example/issue/ENG-123'],
    ['a space', `${TICKET}/a b`],
    ['a control character', `${TICKET}/\u0007`],
    ['dot segments', `${TICKET}/../../ENG-9`],
    ['a git host link', URL_12],
    ['more than 500 characters', `${TICKET}/${'a'.repeat(500)}`],
  ])('refuses %s on an answer job', (_, url) => {
    expect(answer(url)).toBe(INCOMPLETE_JOB);
  });

  it('refuses every link for a tracker it does not know', () => {
    expect(answer(TICKET, { kind: 'jira', site: 'example' })).toBe(
      INCOMPLETE_JOB,
    );
  });

  it('keeps the git host rule on a changes job', () => {
    const changes = (commentUrl: string) =>
      failureOf({
        kind: 'changes',
        reference: 'ENG-123',
        tracker: LINEAR,
        commentUrl,
        pullRequest: 34,
      });
    expect(changes(URL_12)).toBeUndefined();
    expect(changes(TICKET)).toBe(INCOMPLETE_JOB);
  });

  it('accepts exactly the ticket path without a Linear ticket given', () => {
    expect(isSafeCommentUrl(TICKET, REMOTE)).toBe(false);
    expect(
      isSafeCommentUrl(TICKET, REMOTE, {
        site: 'example',
        reference: 'ENG-123',
      }),
    ).toBe(true);
  });
});

const KEY_TASK: Task = {
  kind: 'build',
  reference: 'ENG-7',
  tracker: { kind: 'linear', site: 'example' },
  bug: false,
};

describe('a key task', () => {
  it('is built from the claim', () => {
    expect(
      taskOf({
        kind: 'build',
        reference: 'ENG-7',
        tracker: LINEAR,
        remote: REMOTE,
      }),
    ).toEqual({ status: 'ok', task: KEY_TASK });
  });
});
