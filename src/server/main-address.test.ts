import { afterEach, describe, expect, it } from 'vitest';
import { createScratchDatabase } from '../test/postgres.ts';
import { sessionsFolder } from '../test/session-logs.ts';
import {
  DATABASE_URL,
  type Run,
  freePort,
  start,
  waitFor,
} from '../test/server-process.ts';

const running: Run[] = [];

afterEach(() => {
  for (const run of running.splice(0)) run.child.kill();
});

describe('pnpm start with FACTORYDECK_HOST and FACTORYDECK_PUBLIC_URL', () => {
  it.each([
    [
      { FACTORYDECK_HOST: 'localhost' },
      'FACTORYDECK_HOST must be an IP address, not localhost.',
    ],
    [
      { FACTORYDECK_PUBLIC_URL: 'https://deck.example.test/team' },
      'FACTORYDECK_PUBLIC_URL must be an http:// or https:// URL with no path, query or credentials, not https://deck.example.test/team.',
    ],
    [
      {
        FACTORYDECK_HOST: ' deck.example.test ',
        FACTORYDECK_PUBLIC_URL: 'ftp://deck.example.test',
      },
      'FACTORYDECK_HOST must be an IP address, not deck.example.test.',
    ],
  ])(
    'exits with code 1 and one line before starting, on %j',
    async (address, line) => {
      const scratch = await createScratchDatabase();
      const folder = await sessionsFolder();
      const run = start({
        DATABASE_URL: scratch.url,
        CLAUDE_PROJECTS_DIR: folder,
        FACTORYDECK_PORT: String(await freePort()),
        ...address,
      });
      try {
        expect(await run.exited).toBe(1);
        expect(run.output()).toBe(`${line}\n`);
        expect(run.errors()).toBe(`${line}\n`);
      } finally {
        await scratch.drop();
      }
    },
  );

  it('prints the public URL start line first, then the schema and setup lines', async () => {
    const scratch = await createScratchDatabase();
    const folder = await sessionsFolder();
    const port = await freePort();
    const run = start({
      DATABASE_URL: scratch.url,
      CLAUDE_PROJECTS_DIR: folder,
      FACTORYDECK_PORT: String(port),
      FACTORYDECK_HOST: '0.0.0.0',
      FACTORYDECK_PUBLIC_URL: 'https://deck.example.test',
    });
    running.push(run);
    try {
      await waitFor(() => run.output().includes('Setup code'));
      expect(run.output()).toMatch(
        new RegExp(
          `^FactoryDeck on https://deck\\.example\\.test \\(listening on 0\\.0\\.0\\.0:${port}\\)\\n` +
            'Database schema up to date \\(0 migrations applied\\)\\.\\n' +
            'No account yet\\. Setup code: [A-Z2-9]{8}\\n$',
        ),
      );
    } finally {
      run.child.kill();
      await run.exited;
      await scratch.drop();
    }
  });

  it('reports another invalid variable before an invalid address', async () => {
    const run = start({
      DATABASE_URL: DATABASE_URL,
      FACTORYDECK_PORT: 'abc',
      FACTORYDECK_HOST: 'localhost',
    });
    expect(await run.exited).toBe(1);
    expect(run.output()).toContain('Invalid environment');
    expect(run.output()).toContain('FACTORYDECK_PORT');
    expect(run.output()).not.toContain('FACTORYDECK_HOST');
  });

  it('exits with code 1 when the address is not on this machine', async () => {
    const run = start({
      DATABASE_URL,
      FACTORYDECK_PORT: String(await freePort()),
      FACTORYDECK_HOST: '192.0.2.1',
    });
    expect(await run.exited).toBe(1);
    expect(run.errors()).toBe(
      'Address 192.0.2.1 is not available on this machine. Set FACTORYDECK_HOST in .env.\n',
    );
  });

  it.each([
    [
      {},
      '127.0.0.1',
      (port: number) => `FactoryDeck on http://127.0.0.1:${port}`,
    ],
    [
      { FACTORYDECK_HOST: '::1', FACTORYDECK_PUBLIC_URL: '' },
      '[::1]',
      (port: number) => `FactoryDeck on http://[::1]:${port}`,
    ],
    [
      {
        FACTORYDECK_HOST: '::',
        FACTORYDECK_PUBLIC_URL: ' HTTPS://Deck.Example.TEST/ ',
      },
      '[::1]',
      (port: number) =>
        `FactoryDeck on https://deck.example.test (listening on [::]:${port})`,
    ],
    [
      {
        FACTORYDECK_HOST: '0.0.0.0',
        FACTORYDECK_PUBLIC_URL: 'http://deck.example.test',
      },
      '127.0.0.1',
      (port: number) =>
        `FactoryDeck on http://deck.example.test (listening on 0.0.0.0:${port})`,
    ],
  ])(
    'listens on %j and prints its start line',
    async (address, reach, line) => {
      const port = await freePort();
      const run = start({
        DATABASE_URL,
        FACTORYDECK_PORT: String(port),
        ...address,
      });
      running.push(run);
      await waitFor(() => run.output().includes('FactoryDeck on'));
      expect(run.output()).toContain(`${line(port)}\n`);
      const response = await fetch(`http://${reach}:${port}/api/health`);
      expect(response.status).toBe(503);
    },
  );
});
