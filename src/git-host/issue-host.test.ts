import { describe, expect, it } from 'vitest';
import { type IssueComment, questionsComment } from './issue-host.ts';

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
