import { describe, expect, it } from 'vitest';
import { fakeCliAnswer } from './fake-git-host-answer.ts';
import { demoGitHub } from './git-host.ts';
import { DEMO_QUESTIONS_AUTHOR } from './git-host-questions.ts';

const NOW = new Date('2026-11-24T10:00:00.000Z');

function waiting() {
  const data = demoGitHub(NOW);
  const issue = data.issues.find((row) =>
    JSON.stringify(row['labels']).includes('agent:needs-spec'),
  );
  if (issue === undefined) throw new Error('No waiting issue in the demo');
  return { data, number: String(issue['number']) };
}

function answer(args: string[]): unknown {
  const { data } = waiting();
  const result = fakeCliAnswer(data, '/nowhere', args);
  if (!('code' in result) || result.code !== 0) {
    throw new Error(`Fake gh failed: ${JSON.stringify(result)}`);
  }
  return JSON.parse(result.stdout);
}

describe('demo spec questions', () => {
  it('gives a waiting issue its questions comment, made before its needs-spec label', () => {
    const { data, number } = waiting();
    const [comment] = data.issueComments?.[number] ?? [];
    expect(comment?.['user']).toEqual({ login: DEMO_QUESTIONS_AUTHOR });
    const added = (data.labelEvents?.[number] ?? []).find(
      (event) => event['__typename'] === 'LabeledEvent',
    );
    const createdAt = new Date(String(comment?.['created_at'])).getTime();
    expect(Number.isNaN(createdAt)).toBe(false);
    expect(createdAt).toBeLessThan(
      new Date(String(added?.['createdAt'])).getTime(),
    );
  });

  it('answers the comment and label calls of the answer route', () => {
    const { data, number } = waiting();
    const base = `repos/${data.repository}/issues/${number}`;
    expect(answer(['api', `${base}/comments?per_page=100&page=1`])).toEqual(
      data.issueComments?.[number],
    );
    expect(answer(['api', `${base}/comments?per_page=100&page=2`])).toEqual([]);
    const posted = answer([
      'api',
      '--method',
      'POST',
      '--raw-field',
      'body=Yes',
      `${base}/comments`,
    ]);
    expect(JSON.stringify(posted)).toContain(`/issues/${number}#issuecomment-`);
    expect(
      answer([
        'api',
        '--method',
        'POST',
        '--raw-field',
        'labels[]=agent:ready',
        `${base}/labels`,
      ]),
    ).toEqual([]);
    expect(
      answer([
        'api',
        '--method',
        'DELETE',
        `${base}/labels/agent%3Aneeds-spec`,
      ]),
    ).toEqual({});
  });
});
