import { describe, expect, it } from 'vitest';
import { managerLinks } from './section-links.ts';
import {
  JIRA_INPUT,
  LINEAR_INPUT,
  addedConnection,
  jiraConnection,
  someConnections,
} from './trackers-fixtures.ts';
import {
  CHECKING_WITH_JIRA,
  CHECKING_WITH_LINEAR,
  EMPTY_TRACKER,
  JIRA_TOKEN_HINT,
  KEEP_KEY_HINT,
  KEEP_TOKEN_HINT,
  LINEAR_KEY_HINT,
  canSave,
  checkingWith,
  keepKeyHint,
  keyLine,
  keyOwnerText,
  keySetByName,
  kindLabel,
  siteLine,
  siteText,
  trackerFields,
  withKind,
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

  it('saves a Linear connection once its three fields are filled once trimmed', () => {
    expect(canSave(LINEAR_INPUT)).toBe(true);
    expect(canSave({ ...LINEAR_INPUT, name: '  ' })).toBe(false);
    expect(canSave({ ...LINEAR_INPUT, team: '' })).toBe(false);
    expect(canSave({ ...LINEAR_INPUT, token: ' \t' })).toBe(false);
  });

  it('saves a Jira connection once its five fields are filled once trimmed', () => {
    expect(canSave(JIRA_INPUT)).toBe(true);
    for (const field of ['name', 'site', 'email', 'team', 'token'] as const) {
      expect(canSave({ ...JIRA_INPUT, [field]: ' ' })).toBe(false);
    }
    expect(canSave({ ...JIRA_INPUT, email: 'not an email' })).toBe(true);
  });

  it('keeps the name and empties every other field on a kind switch', () => {
    expect(withKind(JIRA_INPUT, 'linear')).toEqual({
      ...EMPTY_TRACKER,
      kind: 'linear',
      name: 'Helpdesk',
    });
    expect(withKind(LINEAR_INPUT, 'jira')).toEqual({
      ...EMPTY_TRACKER,
      kind: 'jira',
      name: 'Mobile',
    });
  });

  it('lists the fields of each kind, without the site when editing', () => {
    const labels = (kind: 'linear' | 'jira', editing: boolean) =>
      trackerFields(kind, editing).map(({ label }) => label);
    expect(labels('linear', false)).toEqual([
      'Name',
      'Default team',
      'API key',
    ]);
    expect(labels('linear', true)).toEqual(['Name', 'Default team', 'API key']);
    expect(labels('jira', false)).toEqual([
      'Name',
      'Site',
      'Email',
      'Default project',
      'API token',
    ]);
    expect(labels('jira', true)).toEqual([
      'Name',
      'Email',
      'Default project',
      'API token',
    ]);
    expect(
      trackerFields('jira', false).map(({ placeholder }) => placeholder),
    ).toEqual([undefined, 'acme.atlassian.net', undefined, 'ABC', undefined]);
  });

  it('names the key line, the check and the keep hint of each kind', () => {
    expect(keyLine('linear')).toBe(LINEAR_KEY_HINT);
    expect(keyLine('jira')).toBe(JIRA_TOKEN_HINT);
    expect(checkingWith('linear')).toBe(CHECKING_WITH_LINEAR);
    expect(checkingWith('jira')).toBe(CHECKING_WITH_JIRA);
    expect(keepKeyHint('linear')).toBe(KEEP_KEY_HINT);
    expect(keepKeyHint('jira')).toBe(KEEP_TOKEN_HINT);
  });

  it('shows the site without its scheme', () => {
    expect(siteText(jiraConnection)).toBe('acme.atlassian.net');
    expect(siteLine(jiraConnection)).toBe('Site: acme.atlassian.net');
    const [acme] = someConnections;
    expect(acme && siteText(acme)).toBe('acme');
  });

  it('names the key of a Linear row and the token of a Jira row', () => {
    const [acme] = someConnections;
    expect(acme && keyOwnerText(acme)).toBe('Key');
    expect(keyOwnerText(jiraConnection)).toBe('API token of ada@example.com');
    expect(keyOwnerText({ ...jiraConnection, email: null })).toBe('API token');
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
