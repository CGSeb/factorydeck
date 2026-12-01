import { describe, expect, it } from 'vitest';
import { demoGitHub } from './git-host.ts';

const NOW = new Date('2026-03-12T15:30:00Z');

describe('the milestones of the demo GitHub project', () => {
  it('have an open and a closed milestone, each with issues', () => {
    const data = demoGitHub(NOW);
    expect(data.milestones).toEqual([
      {
        number: 1,
        title: '2.0',
        state: 'closed',
        due_on: '2026-03-05T07:00:00Z',
      },
      {
        number: 2,
        title: '2.1',
        state: 'open',
        due_on: '2026-03-26T07:00:00Z',
      },
    ]);
    const numbersOf = (title: string): unknown[] =>
      data.issues
        .filter((issue) => JSON.stringify(issue['milestone']).includes(title))
        .map((issue) => issue['number']);
    expect(numbersOf('"2.1"')).toEqual([12, 13, 14]);
    expect(numbersOf('"2.0"')).toEqual([11]);
  });
});

describe('the assignees of the demo GitHub project', () => {
  it('give issues with no, one, two and five assignees', () => {
    const counts = new Map(
      demoGitHub(NOW).issues.map((issue) => [
        issue['number'],
        (issue['assignees'] as unknown[]).length,
      ]),
    );
    expect([11, 12, 14, 13].map((number) => counts.get(number))).toEqual([
      0, 1, 2, 5,
    ]);
  });
});
