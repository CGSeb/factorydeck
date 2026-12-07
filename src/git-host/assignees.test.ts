import { describe, expect, it } from 'vitest';
import { assigneesOf } from './assignees.ts';
import { foundAssignees } from './issue-assignees.ts';

describe('assigneesOf', () => {
  it('sorts by login lower-cased, compared by code unit', () => {
    const logins = ['b', 'Z', 'a_1', 'A0', 'é', 'e'];
    expect(
      assigneesOf(
        logins.map((login) => ({ login })),
        'login',
      ).map((a) => a.login),
    ).toEqual(['A0', 'a_1', 'b', 'e', 'Z', 'é']);
  });

  it('keeps one entry per login', () => {
    expect(
      assigneesOf(
        [
          { login: 'ann', name: 'Ann' },
          { login: 'ann', name: 'Other' },
        ],
        'login',
      ),
    ).toEqual([{ login: 'ann', name: 'Ann' }]);
  });

  it('gives none for a missing or malformed list', () => {
    expect(assigneesOf(undefined, 'login')).toEqual([]);
    expect(assigneesOf(null, 'login')).toEqual([]);
    expect(assigneesOf({ login: 'ann' }, 'login')).toEqual([]);
  });
});

describe('foundAssignees', () => {
  const lookup = () => [{ login: 'ann', name: 'Ann' }];
  const key = { project: '/work/app', reference: '1' };

  it('gives none for an issue not found or not collected', () => {
    expect(foundAssignees(lookup, key, { status: 'not-found' })).toEqual([]);
    expect(foundAssignees(lookup, key, { status: 'not-collected' })).toEqual(
      [],
    );
    expect(
      foundAssignees(lookup, key, {
        status: 'found',
        title: 'Issue 1',
        url: 'https://git.example/issues/1',
      }),
    ).toEqual([{ login: 'ann', name: 'Ann' }]);
  });
});
