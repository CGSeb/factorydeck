import { describe, expect, it } from 'vitest';
import { demoGitHub } from './git-host.ts';

const NOW = new Date('2026-03-12T15:30:00Z');

describe('the blocking links of the demo GitHub project', () => {
  it('link issues of the repository and one of another repository', () => {
    const data = demoGitHub(NOW);
    expect(data.repositoryId).toBe('R_example_app');
    expect(data.blockedBy).toEqual({
      '13': [
        { number: 12, repository: { id: 'R_example_app' } },
        { number: 11, repository: { id: 'R_example_app' } },
      ],
      '15': [
        { number: 43, repository: { id: 'R_example_app' } },
        { number: 999, repository: { id: 'R_example_app' } },
        { number: 5, repository: { id: 'R_example_lib' } },
      ],
    });
    const numbers = new Set(data.issues.map((issue) => issue['number']));
    expect([11, 12, 13, 15, 43].every((number) => numbers.has(number))).toBe(
      true,
    );
    expect(numbers.has(999)).toBe(false);
  });
});
