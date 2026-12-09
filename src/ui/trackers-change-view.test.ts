import { describe, expect, it } from 'vitest';
import {
  addedConnection,
  jiraConnection,
  renamedConnection,
  someConnections,
} from './trackers-fixtures.ts';
import {
  EMPTY_TRACKER,
  anyTyped,
  checksWithTracker,
  connectionValues,
  hasChanges,
  trackerChanges,
  withChangedConnections,
} from './trackers-view.ts';

const acme = someConnections[0]!;
const unchanged = connectionValues(acme);

describe('the change of a connection', () => {
  it('starts from the row, with the key empty', () => {
    expect(unchanged).toEqual({
      kind: 'linear',
      name: 'acme',
      site: '',
      email: '',
      team: 'ENG',
      token: '',
    });
    expect(trackerChanges(acme, unchanged)).toEqual({});
    expect(hasChanges(trackerChanges(acme, unchanged))).toBe(false);
  });

  it.each([
    ['a name that only gains spaces', { name: '  acme ' }],
    ['a team in lower case', { team: 'eng' }],
    ['a team with spaces', { team: ' ENG ' }],
    ['a key of spaces', { token: '   ' }],
  ])('counts %s as no change', (_, values) => {
    expect(trackerChanges(acme, { ...unchanged, ...values })).toEqual({});
  });

  it.each([
    ['a new name', { name: 'Zeta' }, { name: 'Zeta' }],
    ['a name in another letter case', { name: 'Acme' }, { name: 'Acme' }],
    ['an emptied name', { name: '' }, { name: '' }],
    ['a new team', { team: 'ops' }, { team: 'ops' }],
    ['an emptied team', { team: ' ' }, { team: ' ' }],
    ['a key', { token: 'lin_api_new' }, { token: 'lin_api_new' }],
  ])('sends only %s', (_, values, expected) => {
    const changes = trackerChanges(acme, { ...unchanged, ...values });
    expect(changes).toEqual(expected);
    expect(hasChanges(changes)).toBe(true);
  });

  it('sends every field changed, and checks with Linear for a team or a key', () => {
    const all = trackerChanges(acme, {
      ...unchanged,
      name: 'Zeta',
      team: 'OPS',
      token: 'lin_api_new',
    });
    expect(all).toEqual({ name: 'Zeta', team: 'OPS', token: 'lin_api_new' });
    expect(checksWithTracker(all)).toBe(true);
    expect(checksWithTracker({ name: 'Zeta' })).toBe(false);
    expect(checksWithTracker({ team: 'OPS' })).toBe(true);
    expect(checksWithTracker({ token: 'lin_api_new' })).toBe(true);
  });
});

describe('the leave prompt', () => {
  it('asks for an add dialog with any field filled', () => {
    expect(anyTyped(EMPTY_TRACKER)).toBe(false);
    expect(anyTyped({ ...EMPTY_TRACKER, kind: 'jira' })).toBe(false);
    expect(anyTyped({ ...EMPTY_TRACKER, name: '  ' })).toBe(false);
    for (const field of ['name', 'site', 'email', 'team', 'token'] as const) {
      expect(anyTyped({ ...EMPTY_TRACKER, kind: 'jira', [field]: 'x' })).toBe(
        true,
      );
    }
  });

  it('asks for an edit dialog with a field changed only', () => {
    expect(
      hasChanges(trackerChanges(acme, { ...unchanged, team: 'eng' })),
    ).toBe(false);
    expect(hasChanges(trackerChanges(acme, { ...unchanged, token: 'k' }))).toBe(
      true,
    );
  });
});

const jira = connectionValues(jiraConnection);

describe('the change of a Jira connection', () => {
  it('starts from the row, with the email and the token empty', () => {
    expect(jira).toEqual({
      kind: 'jira',
      name: 'Jira desk',
      site: '',
      email: 'ada@example.com',
      team: 'ABC',
      token: '',
    });
    expect(trackerChanges(jiraConnection, jira)).toEqual({});
  });

  it('starts from an empty email when the row has none', () => {
    const noEmail = { ...jiraConnection, email: null };
    expect(connectionValues(noEmail).email).toBe('');
    expect(trackerChanges(noEmail, connectionValues(noEmail))).toEqual({});
    expect(
      trackerChanges(noEmail, { ...connectionValues(noEmail), email: 'a@b.c' }),
    ).toEqual({ email: 'a@b.c' });
  });

  it.each([
    ['an email in upper case', { email: 'Ada@Example.COM' }],
    ['an email with spaces', { email: ' ada@example.com ' }],
    ['a project key in lower case', { team: 'abc' }],
    ['a project key with spaces', { team: ' ABC ' }],
    ['a token of spaces', { token: '  ' }],
    ['a site typed anyway', { site: 'other.atlassian.net' }],
  ])('counts %s as no change', (_, values) => {
    expect(trackerChanges(jiraConnection, { ...jira, ...values })).toEqual({});
  });

  it.each([
    ['a new email', { email: 'Bob@Example.com' }, { email: 'Bob@Example.com' }],
    ['an emptied email', { email: ' ' }, { email: ' ' }],
    ['a new project', { team: 'ops' }, { team: 'ops' }],
    ['a token', { token: 'jira_new' }, { token: 'jira_new' }],
    ['a new name', { name: 'Desk' }, { name: 'Desk' }],
  ])('sends only %s, never the site', (_, values, expected) => {
    const changes = trackerChanges(jiraConnection, {
      ...jira,
      site: 'other.atlassian.net',
      ...values,
    });
    expect(changes).toEqual(expected);
    expect(changes).not.toHaveProperty('site');
  });

  it('checks with Jira for an email, a project or a token, not a rename', () => {
    expect(checksWithTracker({ email: 'bob@example.com' })).toBe(true);
    expect(checksWithTracker({ name: 'Desk' })).toBe(false);
  });

  it('never sends an email for a Linear connection', () => {
    expect(trackerChanges(acme, { ...unchanged, email: 'a@b.c' })).toEqual({});
  });
});

describe('the rows after a change', () => {
  it('shows a saved connection at its place in the name order', () => {
    expect(
      withChangedConnections(someConnections, [renamedConnection], []).map(
        ({ name }) => name,
      ),
    ).toEqual(['Support desk', 'Zeta']);
  });

  it('drops a connection removed, or answered 404', () => {
    expect(
      withChangedConnections(
        [...someConnections, addedConnection],
        [],
        [acme.id],
      ).map(({ name }) => name),
    ).toEqual(['Mobile', 'Support desk']);
  });

  it('keeps the last save of a connection', () => {
    const later = { ...renamedConnection, name: 'Beta' };
    expect(
      withChangedConnections(
        someConnections,
        [renamedConnection, later],
        [],
      ).map(({ name }) => name),
    ).toEqual(['Beta', 'Support desk']);
  });
});
