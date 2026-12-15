import { describe, expect, it } from 'vitest';
import { removedVariableLines, validateEnv } from './env.ts';

describe('validateEnv', () => {
  it('accepts a PostgreSQL URL', () => {
    const url = 'postgres://user:secret@localhost:5434/factorydeck';
    expect(validateEnv({ DATABASE_URL: url }).DATABASE_URL).toBe(url);
  });

  it('rejects a missing or non-PostgreSQL URL', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
    expect(() =>
      validateEnv({ DATABASE_URL: 'mysql://localhost/factorydeck' }),
    ).toThrow(/DATABASE_URL/);
  });
});

describe('FACTORYDECK_PORT', () => {
  const DATABASE_URL = 'postgres://user:secret@localhost:5434/factorydeck';

  it('defaults to 4317', () => {
    expect(validateEnv({ DATABASE_URL }).FACTORYDECK_PORT).toBe(4317);
  });

  it('falls back to 4317 when the value is empty', () => {
    expect(
      validateEnv({ DATABASE_URL, FACTORYDECK_PORT: '' }).FACTORYDECK_PORT,
    ).toBe(4317);
  });

  it('reads a port number', () => {
    expect(
      validateEnv({ DATABASE_URL, FACTORYDECK_PORT: '5000' }).FACTORYDECK_PORT,
    ).toBe(5000);
  });

  it('rejects a value that is not a port', () => {
    for (const value of ['abc', '0', '70000', '1.5']) {
      expect(() =>
        validateEnv({ DATABASE_URL, FACTORYDECK_PORT: value }),
      ).toThrow(/FACTORYDECK_PORT/);
    }
  });
});

describe('FACTORYDECK_REFRESH_SECONDS', () => {
  const DATABASE_URL = 'postgres://user:secret@localhost:5434/factorydeck';
  const seconds = (value?: string): number =>
    validateEnv(
      value === undefined
        ? { DATABASE_URL }
        : { DATABASE_URL, FACTORYDECK_REFRESH_SECONDS: value },
    ).FACTORYDECK_REFRESH_SECONDS;

  it('defaults to 10, also when empty', () => {
    expect(seconds()).toBe(10);
    expect(seconds('')).toBe(10);
  });

  it('reads a whole number from 1 to 86400', () => {
    expect(seconds('1')).toBe(1);
    expect(seconds('30')).toBe(30);
    expect(seconds('86400')).toBe(86_400);
  });

  it('rejects anything else', () => {
    for (const value of ['0', '-5', '2.5', '86401', 'often', '  ']) {
      expect(() => seconds(value)).toThrow(
        /Invalid environment[\s\S]*FACTORYDECK_REFRESH_SECONDS/,
      );
    }
  });

  it('does not fall back to the removed interval variable', () => {
    expect(
      validateEnv({ DATABASE_URL, FACTORYDECK_INGEST_INTERVAL_SECONDS: '60' })
        .FACTORYDECK_REFRESH_SECONDS,
    ).toBe(10);
  });
});

describe('removedVariableLines', () => {
  const FROM_THE_CLI = 'sessions come from the CLI (factorydeck push)';
  const CLAUDE = `CLAUDE_PROJECTS_DIR is no longer used: ${FROM_THE_CLI}.`;
  const CODEX = `CODEX_SESSIONS_DIR is no longer used: ${FROM_THE_CLI}.`;
  const INTERVAL = `FACTORYDECK_INGEST_INTERVAL_SECONDS is no longer used: ${FROM_THE_CLI}; pages reload every FACTORYDECK_REFRESH_SECONDS.`;

  it('gives no line for a variable unset, empty or blank', () => {
    expect(removedVariableLines({})).toEqual([]);
    expect(
      removedVariableLines({
        CLAUDE_PROJECTS_DIR: '',
        CODEX_SESSIONS_DIR: '  ',
        FACTORYDECK_INGEST_INTERVAL_SECONDS: '\t',
      }),
    ).toEqual([]);
  });

  it.each([
    ['CLAUDE_PROJECTS_DIR', '~/logs', CLAUDE],
    ['CODEX_SESSIONS_DIR', 'relative/folder', CODEX],
    ['FACTORYDECK_INGEST_INTERVAL_SECONDS', '0', INTERVAL],
    ['FACTORYDECK_INGEST_INTERVAL_SECONDS', 'often', INTERVAL],
  ])('gives the line of %s set to %j', (name, value, line) => {
    expect(removedVariableLines({ [name]: value })).toEqual([line]);
  });

  it('gives one line per variable, in a fixed order', () => {
    expect(
      removedVariableLines({
        FACTORYDECK_INGEST_INTERVAL_SECONDS: '10',
        CODEX_SESSIONS_DIR: '/missing',
        CLAUDE_PROJECTS_DIR: '/logs',
      }),
    ).toEqual([CLAUDE, CODEX, INTERVAL]);
  });
});

describe('FACTORYDECK_INACTIVE_AFTER_MINUTES', () => {
  const DATABASE_URL = 'postgres://user:secret@localhost:5434/factorydeck';
  const minutes = (value?: string): number =>
    validateEnv(
      value === undefined
        ? { DATABASE_URL }
        : { DATABASE_URL, FACTORYDECK_INACTIVE_AFTER_MINUTES: value },
    ).FACTORYDECK_INACTIVE_AFTER_MINUTES;

  it('defaults to 30, also when empty', () => {
    expect(minutes()).toBe(30);
    expect(minutes('')).toBe(30);
  });

  it('reads a whole number of at least 1', () => {
    expect(minutes('1')).toBe(1);
    expect(minutes('90')).toBe(90);
  });

  it('rejects anything else', () => {
    for (const value of ['0', '-5', '2.5', 'soon']) {
      expect(() => minutes(value)).toThrow(
        /FACTORYDECK_INACTIVE_AFTER_MINUTES/,
      );
    }
  });
});

describe('FACTORYDECK_COLLECT_INTERVAL_MINUTES', () => {
  const DATABASE_URL = 'postgres://user:secret@localhost:5434/factorydeck';
  const minutes = (value?: string): number =>
    validateEnv(
      value === undefined
        ? { DATABASE_URL }
        : { DATABASE_URL, FACTORYDECK_COLLECT_INTERVAL_MINUTES: value },
    ).FACTORYDECK_COLLECT_INTERVAL_MINUTES;

  it('defaults to 5, also when empty', () => {
    expect(minutes()).toBe(5);
    expect(minutes('')).toBe(5);
  });

  it('reads a whole number of at least 1', () => {
    expect(minutes('1')).toBe(1);
    expect(minutes('60')).toBe(60);
  });

  it('rejects anything else', () => {
    for (const value of ['0', '-5', '2.5', 'often']) {
      expect(() => minutes(value)).toThrow(
        /FACTORYDECK_COLLECT_INTERVAL_MINUTES/,
      );
    }
  });
});

describe('FACTORYDECK_CONFIG', () => {
  it('is ignored without error, whatever it holds', () => {
    const DATABASE_URL = 'postgres://user:secret@localhost:5434/factorydeck';
    for (const value of [
      '',
      '  ',
      'factorydeck.yml',
      'config/fd.yml',
      '~/fd.yml',
      '/missing/fd.yml',
    ]) {
      const env = validateEnv({ DATABASE_URL, FACTORYDECK_CONFIG: value });
      expect(env).toEqual(validateEnv({ DATABASE_URL }));
      expect(env).not.toHaveProperty('FACTORYDECK_CONFIG');
    }
  });
});

describe('FACTORYDECK_SECRET_KEY', () => {
  const DATABASE_URL = 'postgres://user:secret@localhost:5434/factorydeck';
  const key = (value?: string): string | undefined =>
    validateEnv(
      value === undefined
        ? { DATABASE_URL }
        : { DATABASE_URL, FACTORYDECK_SECRET_KEY: value },
    ).FACTORYDECK_SECRET_KEY;

  it('counts an empty value as unset', () => {
    expect(key()).toBeUndefined();
    expect(key('')).toBeUndefined();
    expect(key('  ')).toBeUndefined();
  });

  it('keeps any other value, so an invalid key never stops the server', () => {
    expect(key('too short')).toBe('too short');
  });
});

describe('FACTORYDECK_CLI_UPDATE_CHECK', () => {
  const DATABASE_URL = 'postgres://user:secret@localhost:5434/factorydeck';
  const check = (value?: string): string =>
    validateEnv(
      value === undefined
        ? { DATABASE_URL }
        : { DATABASE_URL, FACTORYDECK_CLI_UPDATE_CHECK: value },
    ).FACTORYDECK_CLI_UPDATE_CHECK;

  it('is on when unset, empty or blank', () => {
    expect(check()).toBe('on');
    expect(check('')).toBe('on');
    expect(check('  ')).toBe('on');
  });

  it('reads on and off trimmed and without letter case', () => {
    expect(check('on')).toBe('on');
    expect(check(' ON ')).toBe('on');
    expect(check('off')).toBe('off');
    expect(check(' Off\t')).toBe('off');
  });

  it('fails the start on any other value, with the other invalid variables', () => {
    for (const value of ['no', 'false', '0', 'disabled', 'of f']) {
      expect(() =>
        validateEnv({ DATABASE_URL, FACTORYDECK_CLI_UPDATE_CHECK: value }),
      ).toThrow(/FACTORYDECK_CLI_UPDATE_CHECK/);
    }
    expect(() =>
      validateEnv({
        DATABASE_URL: 'mysql://localhost/factorydeck',
        FACTORYDECK_CLI_UPDATE_CHECK: 'maybe',
        FACTORYDECK_NPM_REGISTRY: 'ftp://npm.example.test',
      }),
    ).toThrow(
      /DATABASE_URL[\s\S]*FACTORYDECK_CLI_UPDATE_CHECK[\s\S]*FACTORYDECK_NPM_REGISTRY/,
    );
  });
});

describe('FACTORYDECK_NPM_REGISTRY', () => {
  const DATABASE_URL = 'postgres://user:secret@localhost:5434/factorydeck';
  const registry = (value?: string, check?: string): string =>
    validateEnv({
      DATABASE_URL,
      ...(value === undefined ? {} : { FACTORYDECK_NPM_REGISTRY: value }),
      ...(check === undefined ? {} : { FACTORYDECK_CLI_UPDATE_CHECK: check }),
    }).FACTORYDECK_NPM_REGISTRY;

  it('defaults to the npm registry when unset, empty or blank', () => {
    expect(registry()).toBe('https://registry.npmjs.org');
    expect(registry('')).toBe('https://registry.npmjs.org');
    expect(registry('  ')).toBe('https://registry.npmjs.org');
  });

  it('accepts an http or https URL with a host and maybe a path, without its trailing /', () => {
    expect(registry('https://npm.example.test/')).toBe(
      'https://npm.example.test',
    );
    expect(registry(' http://npm.example.test:8080 ')).toBe(
      'http://npm.example.test:8080',
    );
    expect(registry('https://npm.example.test/repository/npm/')).toBe(
      'https://npm.example.test/repository/npm',
    );
    expect(registry('https://npm.example.test/repository/npm//')).toBe(
      'https://npm.example.test/repository/npm',
    );
  });

  it('fails the start on userinfo, a query, a fragment or anything else', () => {
    for (const value of [
      'https://user:pass@npm.example.test',
      'https://user@npm.example.test',
      'https://@npm.example.test',
      'https://npm.example.test/?token=1',
      'https://npm.example.test/?',
      'https://npm.example.test/#top',
      'ftp://npm.example.test',
      'npm.example.test',
      'file:///tmp/npm',
      'not a url',
    ]) {
      expect(() => registry(value)).toThrow(/FACTORYDECK_NPM_REGISTRY/);
    }
  });

  it('is not read, and never fails the start, with the check off', () => {
    expect(() =>
      registry('https://user:pass@npm.example.test?x#y', ' OFF '),
    ).not.toThrow();
    expect(registry('not a url', 'off')).toBe('https://registry.npmjs.org');
  });

  it('is validated with the check on', () => {
    expect(() => registry('not a url', 'on')).toThrow(
      /FACTORYDECK_NPM_REGISTRY/,
    );
  });
});

describe('the trailing / of FACTORYDECK_NPM_REGISTRY', () => {
  const registry = (value: string): string =>
    validateEnv({
      DATABASE_URL: 'postgres://user:secret@localhost:5434/factorydeck',
      FACTORYDECK_NPM_REGISTRY: value,
    }).FACTORYDECK_NPM_REGISTRY;

  it('keeps a long run of / that a path name ends', () => {
    const path = `${'/'.repeat(10_000)}npm`;
    expect(registry(`https://npm.example.test${path}`)).toBe(
      `https://npm.example.test${path}`,
    );
  });

  it('drops a long run of trailing /', () => {
    expect(registry(`https://npm.example.test/a${'/'.repeat(10_000)}`)).toBe(
      'https://npm.example.test/a',
    );
  });
});
