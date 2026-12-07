import { describe, expect, it } from 'vitest';
import { managerLinks } from './section-links.ts';
import { addedConnection, someConnections } from './trackers-fixtures.ts';
import {
  canSave,
  keySetByName,
  kindLabel,
  notListedYet,
  trackersSummary,
  withAddedConnections,
} from './trackers-view.ts';
import { opensUnderWelcome } from './welcome-routes.ts';

describe('the issue trackers page', () => {
  it('counts the connections', () => {
    expect(trackersSummary(0)).toBe('No connection');
    expect(trackersSummary(1)).toBe('1 connection');
    expect(trackersSummary(2)).toBe('2 connections');
  });

  it('names each kind', () => {
    expect(kindLabel('linear')).toBe('Linear');
    expect(kindLabel('jira')).toBe('Jira');
  });

  it('names who set the key, or a removed account', () => {
    const [byAda, byRemoved] = someConnections;
    expect(byAda && keySetByName(byAda)).toBe('Ada');
    expect(byRemoved && keySetByName(byRemoved)).toBe('a removed account');
  });

  it('saves once the three fields are filled once trimmed', () => {
    expect(canSave({ name: 'Mobile', team: 'ENG', token: 'lin' })).toBe(true);
    expect(canSave({ name: '  ', team: 'ENG', token: 'lin' })).toBe(false);
    expect(canSave({ name: 'Mobile', team: '', token: 'lin' })).toBe(false);
    expect(canSave({ name: 'Mobile', team: 'ENG', token: ' \t' })).toBe(false);
  });

  it('puts an added connection at its place in the name order, without letter case', () => {
    const names = withAddedConnections(someConnections, [addedConnection]).map(
      ({ name }) => name,
    );
    expect(names).toEqual(['acme', 'Mobile', 'Support desk']);
    const lower = { ...addedConnection, id: 9, name: 'beta' };
    expect(
      withAddedConnections(someConnections, [lower]).map(({ name }) => name),
    ).toEqual(['acme', 'beta', 'Support desk']);
  });

  it('shows an added connection once, when the list already has it', () => {
    const listed = [...someConnections, addedConnection];
    expect(withAddedConnections(listed, [addedConnection])).toHaveLength(3);
  });

  it('forgets an added connection once the server lists it', () => {
    const added = [addedConnection];
    expect(notListedYet(added, someConnections)).toBe(added);
    expect(notListedYet(added, [...someConnections, addedConnection])).toEqual(
      [],
    );
  });

  it('opens under the welcome screen', () => {
    expect(opensUnderWelcome('/trackers')).toBe(true);
  });

  it('links managers to it after Projects, current on /trackers', () => {
    const links = managerLinks(true, '/trackers', 'atlas');
    expect(links.map(({ label }) => label)).toEqual([
      'Team',
      'Projects',
      'Issue trackers',
    ]);
    expect(links.at(-1)).toMatchObject({
      icon: 'ticket',
      href: '/trackers?project=atlas',
      current: true,
    });
    expect(managerLinks(true, '/projects', undefined).at(-1)?.current).toBe(
      false,
    );
    expect(managerLinks(false, '/trackers', undefined)).toEqual([]);
  });
});
