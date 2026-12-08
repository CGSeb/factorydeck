import { describe, expect, it } from 'vitest';
import {
  PROJECT_KEY_FORMAT,
  PROJECT_KEY_REQUIRED,
  PROJECT_KEY_UNDERSCORE,
  SITE_FIXED,
  SITE_FORMAT,
  SITE_REQUIRED,
  connectionChanges,
  emailField,
  jiraProjectField,
  newConnectionFields,
  siteField,
} from './connection-fields.ts';

const STORED = 'https://acme.atlassian.net';

describe('siteField', () => {
  it.each([
    'acme',
    'ACME',
    '  acme.atlassian.net ',
    'Acme.Atlassian.Net',
    'https://acme.atlassian.net',
    'HTTPS://acme.atlassian.net/',
  ])('stores %j as the base address', (value) => {
    expect(siteField(value)).toEqual({ ok: true, value: STORED });
  });

  it('accepts names of 1 and 63 characters, with inner hyphens', () => {
    expect(siteField('a')).toEqual({
      ok: true,
      value: 'https://a.atlassian.net',
    });
    const long = `a${'-'.repeat(61)}b`;
    expect(siteField(long)).toEqual({
      ok: true,
      value: `https://${long}.atlassian.net`,
    });
    expect(siteField('my-team2')).toMatchObject({ ok: true });
  });

  it.each([undefined, null, 3, '', '   '])(
    'requires a site for %j',
    (value) => {
      expect(siteField(value)).toEqual({
        ok: false,
        field: 'site',
        message: SITE_REQUIRED,
      });
    },
  );

  it.each([
    'http://acme.atlassian.net',
    'https://acme.atlassian.net:443',
    'https://acme.atlassian.net/jira',
    'https://acme.atlassian.net?x=1',
    'acme.atlassian.net/',
    'https://acme',
    'jira.acme.com',
    'acme.jira.com',
    'acme.atlassian.net.evil.com',
    '-acme',
    'acme-',
    'ac_me',
    'a.b.atlassian.net',
    `a${'b'.repeat(63)}`,
    'ac me',
  ])('refuses %j', (value) => {
    expect(siteField(value)).toEqual({
      ok: false,
      field: 'site',
      message: SITE_FORMAT,
    });
  });
});

describe('emailField', () => {
  it('stores the email trimmed and lower-cased', () => {
    expect(emailField('  Ada@Example.COM ')).toEqual({
      ok: true,
      value: 'ada@example.com',
    });
  });

  it.each([
    [undefined, 'Email is required'],
    ['  ', 'Email is required'],
    [`${'a'.repeat(250)}@b.co`, 'Email must be at most 254 characters'],
    ['ada', 'Email must have one @ with text on both sides'],
    ['@example.com', 'Email must have one @ with text on both sides'],
    ['a@b@c', 'Email must have one @ with text on both sides'],
  ])('refuses %j', (value, message) => {
    expect(emailField(value)).toEqual({ ok: false, field: 'email', message });
  });
});

describe('jiraProjectField', () => {
  it('stores the key trimmed and upper-cased, one letter included', () => {
    expect(jiraProjectField(' abc1 ')).toEqual({ ok: true, value: 'ABC1' });
    expect(jiraProjectField('a')).toEqual({ ok: true, value: 'A' });
  });

  it.each([
    [undefined, PROJECT_KEY_REQUIRED],
    [7, PROJECT_KEY_REQUIRED],
    ['  ', PROJECT_KEY_REQUIRED],
    ['ab_c', PROJECT_KEY_UNDERSCORE],
    ['_', PROJECT_KEY_UNDERSCORE],
    ['1ABC', PROJECT_KEY_FORMAT],
    ['ABCDEFGHIJK', PROJECT_KEY_FORMAT],
    ['AB-C', PROJECT_KEY_FORMAT],
  ])('refuses %j', (value, message) => {
    expect(jiraProjectField(value)).toEqual({
      ok: false,
      field: 'team',
      message,
    });
  });
});

describe('newConnectionFields for Jira', () => {
  const valid = {
    kind: 'jira',
    name: ' Acme ',
    site: 'Acme',
    email: 'Ada@Example.com',
    team: 'abc',
    token: ' secret ',
  };

  it('reads every field', () => {
    expect(newConnectionFields(valid)).toEqual({
      ok: true,
      value: {
        kind: 'jira',
        name: 'Acme',
        site: STORED,
        email: 'ada@example.com',
        team: 'ABC',
        token: 'secret',
      },
    });
  });

  it('refuses the first invalid field in the order kind, name, site, email, team, token', () => {
    const bad = { name: '', site: 'x.com', email: 'x', team: '_', token: '' };
    const order = ['name', 'site', 'email', 'team', 'token'] as const;
    for (const [index, field] of order.entries()) {
      const body: Record<string, unknown> = { ...valid };
      for (const later of order.slice(index)) body[later] = bad[later];
      expect(newConnectionFields(body)).toMatchObject({ ok: false, field });
    }
    expect(newConnectionFields({ ...valid, kind: 'Jira' })).toMatchObject({
      ok: false,
      field: 'kind',
    });
  });

  it('ignores the site and the email of a Linear connection', () => {
    expect(
      newConnectionFields({ ...valid, kind: 'linear', site: 3, email: 'x' }),
    ).toEqual({
      ok: true,
      value: { kind: 'linear', name: 'Acme', team: 'ABC', token: 'secret' },
    });
  });
});

describe('connectionChanges', () => {
  it('reads the email, the project key and the token of a Jira connection', () => {
    expect(
      connectionChanges(
        { email: ' B@Example.com ', team: 'ops', token: 't' },
        'jira',
      ),
    ).toEqual({
      ok: true,
      value: { email: 'b@example.com', team: 'OPS', token: 't' },
    });
    expect(connectionChanges({ team: 'o_ps' }, 'jira')).toEqual({
      ok: false,
      field: 'team',
      message: PROJECT_KEY_UNDERSCORE,
    });
  });

  it('refuses a site for both kinds, after the name and before the rest', () => {
    for (const kind of ['linear', 'jira'] as const) {
      expect(connectionChanges({ site: STORED }, kind)).toEqual({
        ok: false,
        field: 'site',
        message: SITE_FIXED,
      });
      expect(connectionChanges({ name: '', site: null }, kind)).toMatchObject({
        field: 'name',
      });
      expect(
        connectionChanges({ site: null, email: '', team: '', token: '' }, kind),
      ).toMatchObject({ field: 'site' });
    }
  });

  it('ignores the email of a Linear connection', () => {
    expect(connectionChanges({ email: 'x' }, 'linear')).toEqual({
      ok: true,
      value: {},
    });
  });
});
