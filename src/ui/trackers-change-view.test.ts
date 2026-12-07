import { describe, expect, it } from 'vitest';
import {
  addedConnection,
  renamedConnection,
  someConnections,
} from './trackers-fixtures.ts';
import {
  anyTyped,
  checksWithLinear,
  connectionValues,
  hasChanges,
  trackerChanges,
  withChangedConnections,
} from './trackers-view.ts';

const acme = someConnections[0]!;
const unchanged = connectionValues(acme);

describe('the change of a connection', () => {
  it('starts from the row, with the key empty', () => {
    expect(unchanged).toEqual({ name: 'acme', team: 'ENG', token: '' });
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
      name: 'Zeta',
      team: 'OPS',
      token: 'lin_api_new',
    });
    expect(all).toEqual({ name: 'Zeta', team: 'OPS', token: 'lin_api_new' });
    expect(checksWithLinear(all)).toBe(true);
    expect(checksWithLinear({ name: 'Zeta' })).toBe(false);
    expect(checksWithLinear({ team: 'OPS' })).toBe(true);
    expect(checksWithLinear({ token: 'lin_api_new' })).toBe(true);
  });
});

describe('the leave prompt', () => {
  it('asks for an add dialog with any field filled', () => {
    expect(anyTyped({ name: '', team: '', token: '' })).toBe(false);
    expect(anyTyped({ name: '  ', team: '', token: '' })).toBe(false);
    expect(anyTyped({ name: 'Mobile', team: '', token: '' })).toBe(true);
    expect(anyTyped({ name: '', team: 'E', token: '' })).toBe(true);
    expect(anyTyped({ name: '', team: '', token: 'k' })).toBe(true);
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
