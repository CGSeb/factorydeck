import { describe, expect, it } from 'vitest';
import {
  MAX_NAME_CODE_POINTS,
  NOT_AN_ACCOUNT,
  appName,
  hostnameOf,
  manifestAction,
  manifestOf,
  ownerField,
  randomSuffix,
} from './manifest.ts';

describe('ownerField', () => {
  it.each([undefined, null, '', '   '])(
    'reads %j as the personal account',
    (owner) => {
      expect(ownerField(owner === undefined ? {} : { owner })).toEqual({
        ok: true,
        owner: null,
      });
    },
  );

  it.each([
    ['example-org', 'example-org'],
    ['  Example-Org9 ', 'Example-Org9'],
    ['a', 'a'],
    ['a'.repeat(39), 'a'.repeat(39)],
    ['a-b-c', 'a-b-c'],
  ])('keeps %j as %j', (owner, kept) => {
    expect(ownerField({ owner })).toEqual({ ok: true, owner: kept });
  });

  it.each([
    42,
    true,
    ['org'],
    { login: 'org' },
    '-org',
    'org-',
    'my--org',
    'a'.repeat(40),
    'my_org',
    'my.org',
    'my org',
    'orgé',
    'org/../x',
  ])('refuses %j', (owner) => {
    expect(ownerField({ owner })).toEqual({ ok: false, error: NOT_AN_ACCOUNT });
  });
});

describe('appName', () => {
  it('names the app after the host name and the suffix', () => {
    expect(appName('deck.example.test', 'ab2c')).toBe(
      'FactoryDeck deck.example.test ab2c',
    );
  });

  it('shortens a long host name, never the suffix, to 34 code points', () => {
    const name = appName('factorydeck.internal.example.test', 'wxyz');
    expect(name).toBe('FactoryDeck factorydeck.inter wxyz');
    expect(Array.from(name)).toHaveLength(MAX_NAME_CODE_POINTS);
    expect(name.endsWith(' wxyz')).toBe(true);
  });

  it.each([
    ['deck.example.tes.more', 'FactoryDeck deck.example.tes abcd'],
    ['factorydeck-host-.example', 'FactoryDeck factorydeck-host abcd'],
    ['team.factory.deck.example', 'FactoryDeck team.factory.deck abcd'],
    ['deck----------------x', 'FactoryDeck deck abcd'],
  ])(
    'removes a trailing dot, hyphen or space of the shortened %j',
    (host, name) => {
      const made = appName(host, 'abcd');
      expect(made).toBe(name);
      expect(Array.from(made).length).toBeLessThanOrEqual(MAX_NAME_CODE_POINTS);
    },
  );

  it('counts code points, not UTF-16 units', () => {
    const name = appName('😀'.repeat(30), 'abcd');
    expect(Array.from(name)).toHaveLength(MAX_NAME_CODE_POINTS);
    expect(name).toBe(`FactoryDeck ${'😀'.repeat(17)} abcd`);
  });

  it('keeps a name for an empty host name', () => {
    expect(appName('', 'abcd')).toBe('FactoryDeck abcd');
  });
});

describe('randomSuffix', () => {
  it('is 4 lower-case base32 characters', () => {
    for (let i = 0; i < 50; i += 1) {
      expect(randomSuffix()).toMatch(/^[a-z2-7]{4}$/);
    }
  });

  it('maps each random byte onto the base32 alphabet', () => {
    expect(randomSuffix(() => Buffer.from([0, 25, 26, 255]))).toBe('az27');
  });
});

describe('manifestOf', () => {
  it('builds the manifest of the origin', () => {
    expect(
      manifestOf('https://deck.example.test', 'FactoryDeck x abcd'),
    ).toEqual({
      name: 'FactoryDeck x abcd',
      url: 'https://deck.example.test',
      redirect_url: 'https://deck.example.test/api/admin/github-app/callback',
      setup_url: 'https://deck.example.test/projects#github-app',
      setup_on_update: true,
      public: true,
      hook_attributes: {
        url: 'https://deck.example.test/api/github-app/webhook',
        active: false,
      },
      default_events: [],
      default_permissions: {
        metadata: 'read',
        actions: 'read',
        contents: 'write',
        issues: 'write',
        pull_requests: 'write',
        workflows: 'write',
        checks: 'read',
        statuses: 'read',
      },
    });
  });

  it('reads the host name of an origin without its port', () => {
    expect(hostnameOf('http://127.0.0.1:5173')).toBe('127.0.0.1');
  });
});

describe('manifestAction', () => {
  it('posts to the personal settings without an owner', () => {
    expect(manifestAction(null, 'st-ate')).toBe(
      'https://github.com/settings/apps/new?state=st-ate',
    );
  });

  it('posts to the organisation settings of an owner', () => {
    expect(manifestAction('example-org', 'st_ate')).toBe(
      'https://github.com/organizations/example-org/settings/apps/new?state=st_ate',
    );
  });
});

describe('the trailing separators of the app name host', () => {
  it('drops the dots, dashes and spaces that end the kept host', () => {
    expect(appName('deck.example. -', 'ab2c')).toBe(
      'FactoryDeck deck.example ab2c',
    );
    expect(appName('.- ', 'ab2c')).toBe('FactoryDeck ab2c');
  });

  it('drops a long run of dots cut before the character that ends it', () => {
    expect(appName(`${'.'.repeat(10_000)}x`, 'ab2c')).toBe('FactoryDeck ab2c');
    expect(appName(`a${'-'.repeat(10_000)}x`, 'ab2c')).toBe(
      'FactoryDeck a ab2c',
    );
  });
});
