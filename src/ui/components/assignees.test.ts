import { describe, expect, it } from 'vitest';
import {
  assigneeFullText,
  assigneesFullText,
  assigneesShortText,
  assigneesSpokenText,
} from './assignees.ts';

const people = (...logins: string[]) =>
  logins.map((login) => ({ login, name: '' }));

describe('assigneesShortText', () => {
  it('shows one or two logins with an @', () => {
    expect(assigneesShortText(people('ada'))).toBe('@ada');
    expect(assigneesShortText(people('ada', 'bob'))).toBe('@ada @bob');
  });

  it('shows the first two in their order, then +k for the others', () => {
    expect(assigneesShortText(people('ada', 'bob', 'cy', 'dee', 'eve'))).toBe(
      '@ada @bob +3',
    );
    expect(assigneesShortText(people('ada', 'bob', 'cy'))).toBe('@ada @bob +1');
  });

  it('is empty without assignee', () => {
    expect(assigneesShortText([])).toBe('');
  });
});

describe('assigneesSpokenText', () => {
  it('reads one or two logins', () => {
    expect(assigneesSpokenText(people('ada'))).toBe('Assigned to ada');
    expect(assigneesSpokenText(people('ada', 'bob'))).toBe(
      'Assigned to ada, bob',
    );
  });

  it('reads how many more beyond two', () => {
    expect(assigneesSpokenText(people('ada', 'bob', 'cy', 'dee', 'eve'))).toBe(
      'Assigned to ada, bob and 3 more',
    );
  });
});

describe('assigneeFullText', () => {
  it('shows the name then the login', () => {
    expect(assigneeFullText({ login: 'ada', name: 'Ada Lovelace' })).toBe(
      'Ada Lovelace (@ada)',
    );
  });

  it('shows the login alone when the name is empty', () => {
    expect(assigneeFullText({ login: 'ada', name: '' })).toBe('@ada');
  });

  it('shows the login alone when the name equals it without letter case', () => {
    expect(assigneeFullText({ login: 'ada-dev', name: 'Ada-Dev' })).toBe(
      '@ada-dev',
    );
  });
});

describe('assigneesFullText', () => {
  it('lists every assignee', () => {
    expect(
      assigneesFullText([
        { login: 'ada', name: 'Ada Lovelace' },
        ...people('bob', 'cy', 'dee'),
      ]),
    ).toBe('Ada Lovelace (@ada), @bob, @cy, @dee');
  });

  it('shows None without assignee', () => {
    expect(assigneesFullText([])).toBe('None');
  });
});
