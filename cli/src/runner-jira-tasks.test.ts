import { describe, expect, it } from 'vitest';
import {
  INCOMPLETE_JOB,
  type JobOrder,
  isSafeCommentUrl,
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
const SITE = 'https://acme.atlassian.net';
const JIRA = { kind: 'jira', site: SITE, team: 'ABC' };
const TICKET = `${SITE}/browse/ABC-45`;

const TO_READY_LABELS =
  'If issue #12 still has the needs-spec label, move its labels from the needs-spec label to the ready label.';
const TO_READY_STATES =
  'If issue ABC-45 is still in the needs-spec state, move it from the needs-spec state to the ready state.';
const TO_NEEDS_SPEC_LABELS =
  "move the issue's labels from the ready label to the needs-spec label";
const TO_NEEDS_SPEC_STATES =
  'move the issue from the ready state to the needs-spec state';
const TO_WORKING_LABELS =
  'move the labels of issue #12 from the review label to the working label';
const TO_WORKING_STATES =
  'move issue ABC-45 from the review state to the working state';

function promptOf(order: Omit<JobOrder, 'remote'>): string {
  const read = taskOf({ ...order, remote: REMOTE });
  if (read.status !== 'ok') throw new Error(read.failure);
  return promptFor(read.task);
}

function failureOf(order: Omit<JobOrder, 'remote'>): string | undefined {
  const read = taskOf({ ...order, remote: REMOTE });
  return read.status === 'failed' ? read.failure : undefined;
}

describe('the prompts of a Jira job', () => {
  it('names the ticket by its key in a build and a fix', () => {
    const build = promptOf({
      kind: 'build',
      reference: 'ABC-45',
      tracker: JIRA,
    });
    expect(build).toBe(BUILD.replaceAll('#12', 'ABC-45'));
    expect(
      build.startsWith('Build issue ABC-45 with the build-feature skill'),
    ).toBe(true);
    expect(
      promptOf({
        kind: 'fix',
        reference: 'ABC-45',
        tracker: JIRA,
        issueKind: 'bug',
      }),
    ).toBe(FIX.replaceAll('#12', 'ABC-45'));
  });

  it.each([
    ['a feature', 'feature', ANSWER_FEATURE],
    ['a bug', 'bug', ANSWER_BUG],
  ])('names states in the answer prompt of %s', (_, issueKind, text) => {
    const prompt = promptOf({
      kind: 'answer',
      reference: 'ABC-45',
      tracker: JIRA,
      commentUrl: TICKET,
      issueKind,
    });
    expect(prompt).toContain(TO_READY_STATES);
    expect(prompt).toBe(
      text
        .replace(TO_READY_LABELS, TO_READY_STATES)
        .replace(TO_NEEDS_SPEC_LABELS, TO_NEEDS_SPEC_STATES)
        .replaceAll('#12', 'ABC-45')
        .replace(URL_12, TICKET),
    );
  });

  it.each([
    ['a feature', 'feature', CHANGES_FEATURE],
    ['a bug', 'bug', CHANGES_BUG],
  ])('names states in the changes prompt of %s', (_, issueKind, text) => {
    const prompt = promptOf({
      kind: 'changes',
      reference: 'ABC-45',
      tracker: JIRA,
      commentUrl: URL_12,
      pullRequest: 34,
      issueKind,
    });
    expect(prompt).toContain(TO_WORKING_STATES);
    expect(prompt).toBe(
      text
        .replace(TO_WORKING_LABELS, TO_WORKING_STATES)
        .replaceAll('issue #12', 'issue ABC-45'),
    );
  });
});

describe('the comment link of a Jira job', () => {
  const answer = (commentUrl: unknown, tracker: unknown = JIRA) =>
    failureOf({ kind: 'answer', reference: 'ABC-45', tracker, commentUrl });

  it.each([
    TICKET,
    `${TICKET}?focusedCommentId=10000`,
    `${TICKET}#comment-10000`,
    'https://ACME.Atlassian.NET/browse/ABC-45',
    'HTTPS://acme.atlassian.net/browse/ABC-45',
  ])('accepts %s on an answer job', (url) => {
    expect(answer(url)).toBeUndefined();
  });

  it('accepts a site sent in capitals', () => {
    expect(
      answer(TICKET, { ...JIRA, site: 'https://ACME.atlassian.net' }),
    ).toBeUndefined();
  });

  it.each([
    ['another site', 'https://other.atlassian.net/browse/ABC-45'],
    [
      'a site under the site',
      'https://acme.atlassian.net.example.test/browse/ABC-45',
    ],
    ['another reference', `${SITE}/browse/ABC-4`],
    ['a longer reference', `${SITE}/browse/ABC-456`],
    ['a reference in another case', `${SITE}/browse/abc-45`],
    ['a trailing slash', `${TICKET}/`],
    ['a path after the reference', `${TICKET}/x`],
    ['http', 'http://acme.atlassian.net/browse/ABC-45'],
    ['a port', 'https://acme.atlassian.net:8443/browse/ABC-45'],
    ['the default port', 'https://acme.atlassian.net:443/browse/ABC-45'],
    ['user info', 'https://x@acme.atlassian.net/browse/ABC-45'],
    ['a percent-encoded path', `${SITE}/%62rowse/ABC-45`],
    ['a path in capitals', `${SITE}/BROWSE/ABC-45`],
    ['a path in mixed case', `${SITE}/Browse/ABC-45`],
    ['a percent-encoded reference', `${SITE}/browse/ABC%2D45`],
    ['another path', `${SITE}/jira/browse/ABC-45`],
    ['a space', `${TICKET}?a b`],
    ['a control character', `${TICKET}#\u0007`],
    ['a git host link', URL_12],
    ['more than 500 characters', `${TICKET}?${'a'.repeat(500)}`],
  ])('refuses %s on an answer job', (_, url) => {
    expect(answer(url)).toBe(INCOMPLETE_JOB);
  });

  it.each([
    ['a site without its scheme', 'acme.atlassian.net'],
    ['an http site', 'http://acme.atlassian.net'],
    ['a site with a trailing slash', `${SITE}/`],
    ['a site with a path', `${SITE}/jira`],
    ['a site with the default port', 'https://acme.atlassian.net:443'],
    ['a site with a port', 'https://acme.atlassian.net:8443'],
    ['a site with a query', `${SITE}?x=1`],
    ['a site with user info', 'https://x@acme.atlassian.net'],
  ])('refuses every link when the tracker has %s', (_, site) => {
    expect(answer(TICKET, { ...JIRA, site })).toBe(INCOMPLETE_JOB);
    expect(answer(`${site}/browse/ABC-45`, { ...JIRA, site })).toBe(
      INCOMPLETE_JOB,
    );
  });

  it('refuses every link for a tracker of a kind it does not know', () => {
    expect(answer(TICKET, { ...JIRA, kind: 'youtrack' })).toBe(INCOMPLETE_JOB);
    expect(answer(URL_12, { ...JIRA, kind: 'youtrack' })).toBe(INCOMPLETE_JOB);
  });

  it('keeps the git host rule on a changes job', () => {
    const changes = (commentUrl: string) =>
      failureOf({
        kind: 'changes',
        reference: 'ABC-45',
        tracker: JIRA,
        commentUrl,
        pullRequest: 34,
      });
    expect(changes(URL_12)).toBeUndefined();
    expect(changes(TICKET)).toBe(INCOMPLETE_JOB);
  });

  it('accepts the ticket link only with its Jira ticket given', () => {
    expect(isSafeCommentUrl(TICKET, REMOTE)).toBe(false);
    expect(
      isSafeCommentUrl(TICKET, REMOTE, {
        kind: 'jira',
        site: SITE,
        reference: 'ABC-45',
      }),
    ).toBe(true);
  });
});
