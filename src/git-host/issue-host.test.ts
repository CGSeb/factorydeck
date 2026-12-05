import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IssueCli } from './issue-cli.ts';
import {
  type IssueComment,
  type IssueTarget,
  issueHost,
  questionsComment,
} from './issue-host.ts';

function comment(createdAt: string, body = createdAt): IssueComment {
  return {
    url: `https://example.test/${body}`,
    author: 'bot',
    createdAt,
    body,
  };
}

const added = (at: string) => ({ added: true, at });
const removed = (at: string) => ({ added: false, at });

describe('questionsComment', () => {
  it('takes the latest comment at or before the label, never a reply after it', () => {
    const comments = [
      comment('2026-03-12T09:00:00.000Z', 'spec'),
      comment('2026-03-12T09:10:00.000Z', 'questions'),
      comment('2026-03-12T09:30:00.000Z', 'reply'),
    ];
    expect(
      questionsComment(comments, [added('2026-03-12T09:11:00.000Z')])?.body,
    ).toBe('questions');
  });

  it('counts a comment created in the same second as the label', () => {
    const comments = [
      comment('2026-03-12T09:00:00.000Z', 'old'),
      comment('2026-03-12T09:11:00.900Z', 'questions'),
    ];
    expect(
      questionsComment(comments, [added('2026-03-12T09:11:00.000Z')])?.body,
    ).toBe('questions');
    expect(
      questionsComment(comments, [added('2026-03-12T09:10:59.999Z')])?.body,
    ).toBe('old');
  });

  it('starts after the removal before the last addition', () => {
    const history = [
      added('2026-03-12T09:00:00.000Z'),
      removed('2026-03-12T10:00:00.000Z'),
      added('2026-03-12T12:00:00.000Z'),
    ];
    const first = comment('2026-03-12T08:59:00.000Z', 'first questions');
    const answer = comment('2026-03-12T10:00:00.400Z', 'answer');
    const second = comment('2026-03-12T11:59:00.000Z', 'second questions');
    expect(questionsComment([first, answer, second], history)?.body).toBe(
      'second questions',
    );
    expect(questionsComment([first, answer], history)).toBeUndefined();
  });

  it('reads the history in time order whatever its stored order', () => {
    const history = [
      added('2026-03-12T12:00:00.000Z'),
      added('2026-03-12T09:00:00.000Z'),
      removed('2026-03-12T10:00:00.000Z'),
    ];
    const comments = [
      comment('2026-03-12T08:00:00.000Z', 'first'),
      comment('2026-03-12T11:00:00.000Z', 'second'),
    ];
    expect(questionsComment(comments, history)?.body).toBe('second');
  });

  it('takes the latest comment of the issue without a stored addition', () => {
    const comments = [
      comment('2026-03-12T09:30:00.000Z', 'latest'),
      comment('2026-03-12T09:00:00.000Z', 'earlier'),
    ];
    expect(questionsComment(comments, [])?.body).toBe('latest');
    expect(
      questionsComment(comments, [removed('2026-03-12T09:10:00.000Z')])?.body,
    ).toBe('latest');
    expect(questionsComment([], [])).toBeUndefined();
  });
});

const TARGET: IssueTarget = {
  gitHost: 'github',
  host: 'github.com',
  path: 'owner/shop',
  issue: 12,
  issueUrl: 'https://github.com/owner/shop/issues/12',
};

const FULL_PAGE = Array.from({ length: 100 }, (_, index) => ({
  html_url: `https://example.test/${String(index)}`,
  user: { login: 'bot' },
  created_at: '2026-03-12T08:00:00Z',
  body: 'old',
}));

describe('issueHost comments', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives each page what is left of one time budget, and fails once it is spent', async () => {
    vi.useFakeTimers();
    const budgets: (number | undefined)[] = [];
    const cli: IssueCli = (_args, timeoutMs) => {
      budgets.push(timeoutMs);
      vi.advanceTimersByTime(800);
      return Promise.resolve({ ok: true, value: FULL_PAGE });
    };
    const outcome = await issueHost(cli, TARGET, 1500).comments();
    expect(budgets).toEqual([1500, 700]);
    expect(outcome).toEqual({
      ok: false,
      error: 'Could not reach github.com',
    });
  });

  it('reads every page within the budget', async () => {
    vi.useFakeTimers();
    const budgets: (number | undefined)[] = [];
    const cli: IssueCli = (_args, timeoutMs) => {
      budgets.push(timeoutMs);
      vi.advanceTimersByTime(800);
      return Promise.resolve({
        ok: true,
        value: budgets.length < 2 ? FULL_PAGE : [],
      });
    };
    const outcome = await issueHost(cli, TARGET, 4000).comments();
    expect(budgets).toEqual([4000, 3200]);
    expect(outcome.ok && outcome.value).toHaveLength(100);
  });
});
