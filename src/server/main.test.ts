import type { Server } from 'node:net';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../auth/secrets.ts';
import { createDatabase } from '../db/client.ts';
import { account } from '../db/schema.ts';
import { createScratchDatabase } from '../test/postgres.ts';
import {
  assistant,
  installFactory,
  sessionsFolder,
  writeLog,
} from '../test/session-logs.ts';
import {
  DATABASE_URL,
  type Run,
  freePort,
  occupy,
  portOf,
  start,
  waitFor,
} from '../test/server-process.ts';

const running: Run[] = [];
const occupied: Server[] = [];

afterEach(() => {
  for (const run of running.splice(0)) run.child.kill();
  for (const server of occupied.splice(0)) server.close();
});

describe('pnpm start', () => {
  it('listens on 127.0.0.1 and prints its URL', async () => {
    const free = await occupy();
    const port = portOf(free);
    await new Promise((resolve) => free.close(resolve));
    const run = start({ DATABASE_URL, FACTORYDECK_PORT: String(port) });
    running.push(run);
    await waitFor(() => run.output().includes('FactoryDeck on'));
    expect(run.output()).toContain(`FactoryDeck on http://127.0.0.1:${port}`);
    for (let request = 0; request < 2; request++) {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        status: 'degraded',
        database: 'unreachable',
      });
    }
    expect(run.child.exitCode).toBeNull();
  });

  it('exits with code 1 when the port is already in use', async () => {
    const taken = await occupy();
    occupied.push(taken);
    const port = portOf(taken);
    const run = start({ DATABASE_URL, FACTORYDECK_PORT: String(port) });
    expect(await run.exited).toBe(1);
    expect(run.output()).toContain(
      `Port ${port} is already in use. Set FACTORYDECK_PORT in .env.`,
    );
  });

  it('exits with code 1 listing every invalid variable', async () => {
    const run = start({
      DATABASE_URL: 'mysql://localhost/x',
      FACTORYDECK_PORT: 'abc',
      FACTORYDECK_REFRESH_SECONDS: '86401',
      FACTORYDECK_INACTIVE_AFTER_MINUTES: '0',
    });
    expect(await run.exited).toBe(1);
    expect(run.output()).toContain('Invalid environment');
    expect(run.output()).toContain('DATABASE_URL');
    expect(run.output()).toContain('FACTORYDECK_PORT');
    expect(run.output()).toContain('FACTORYDECK_REFRESH_SECONDS');
    expect(run.output()).toContain('FACTORYDECK_INACTIVE_AFTER_MINUTES');
  });

  it('logs a setup code at start while no account exists, and nothing once one does', async () => {
    const scratch = await createScratchDatabase();
    const env = async (): Promise<Record<string, string>> => {
      const free = await occupy();
      const port = portOf(free);
      await new Promise((resolve) => free.close(resolve));
      return {
        DATABASE_URL: scratch.url,
        FACTORYDECK_PORT: String(port),
      };
    };
    const codeLine = /No account yet\. Setup code: ([A-Z2-9]{8})\n/;
    try {
      const codes: string[] = [];
      for (let i = 0; i < 2; i++) {
        const run = start(await env());
        running.push(run);
        await waitFor(() => run.output().includes('Setup code'));
        expect(run.output()).toMatch(
          /^FactoryDeck on http:\/\/127\.0\.0\.1:\d+\nDatabase schema up to date \(0 migrations applied\)\.\nNo account yet\. Setup code: [A-Z2-9]{8}\n$/,
        );
        codes.push(codeLine.exec(run.output())?.[1] ?? '');
        expect(run.output().match(/Setup code/g)).toHaveLength(1);
        run.child.kill();
        await run.exited;
      }
      expect(codes[0]).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
      expect(codes[1]).not.toBe(codes[0]);

      const { db, close } = createDatabase(scratch.url);
      await db.insert(account).values({
        email: 'ada@example.test',
        name: 'Ada',
        passwordHash: 'scrypt$c2FsdA$a2V5',
        role: 'manager',
        createdAt: new Date(),
      });
      await close();
      const set = await env();
      const run = start(set);
      running.push(run);
      await waitFor(() => run.output().includes('Database schema up to date'));
      const state = await fetch(
        `http://127.0.0.1:${set['FACTORYDECK_PORT']}/api/auth/state`,
      );
      expect(await state.json()).toEqual({ setup: false });
      expect(run.output()).toBe(
        `FactoryDeck on http://127.0.0.1:${set['FACTORYDECK_PORT']}\nDatabase schema up to date (0 migrations applied).\n`,
      );
      run.child.kill();
      await run.exited;
    } finally {
      await scratch.drop();
    }
  }, 20_000);

  const FROM_THE_CLI = 'sessions come from the CLI (factorydeck push)';
  const CLAUDE_LINE = `CLAUDE_PROJECTS_DIR is no longer used: ${FROM_THE_CLI}.`;
  const CODEX_LINE = `CODEX_SESSIONS_DIR is no longer used: ${FROM_THE_CLI}.`;
  const INTERVAL_LINE = `FACTORYDECK_INGEST_INTERVAL_SECONDS is no longer used: ${FROM_THE_CLI}; pages reload every FACTORYDECK_REFRESH_SECONDS.`;

  it.each([
    [{ CLAUDE_PROJECTS_DIR: '/missing' }, [CLAUDE_LINE]],
    [{ CODEX_SESSIONS_DIR: '~/codex' }, [CODEX_LINE]],
    [{ FACTORYDECK_INGEST_INTERVAL_SECONDS: '0' }, [INTERVAL_LINE]],
    [
      {
        FACTORYDECK_INGEST_INTERVAL_SECONDS: '10',
        CODEX_SESSIONS_DIR: 'codex',
        CLAUDE_PROJECTS_DIR: 'claude',
      },
      [CLAUDE_LINE, CODEX_LINE, INTERVAL_LINE],
    ],
  ])('starts with %j and says so on stderr', async (set, lines) => {
    const port = await freePort();
    const run = start({
      DATABASE_URL,
      FACTORYDECK_PORT: String(port),
      ...set,
    });
    running.push(run);
    const warnings = lines.map((line) => `${line}\n`).join('');
    await waitFor(
      () =>
        run.output().includes('FactoryDeck on') &&
        run.errors().includes(warnings),
    );
    expect(run.output()).toContain(`FactoryDeck on http://127.0.0.1:${port}\n`);
    expect(run.errors().startsWith(warnings)).toBe(true);
    expect(run.errors()).not.toContain('FactoryDeck on');
    expect(run.errors().match(/no longer used/g)).toHaveLength(lines.length);
    expect(run.child.exitCode).toBeNull();
  });

  it('warns about a removed variable before the listen line', async () => {
    const port = await freePort();
    const run = start(
      {
        DATABASE_URL,
        FACTORYDECK_PORT: String(port),
        FACTORYDECK_INGEST_INTERVAL_SECONDS: '0',
      },
      undefined,
      'merged',
    );
    running.push(run);
    await waitFor(() => run.output().includes('FactoryDeck on'));
    expect(run.output()).toContain(
      `${INTERVAL_LINE}\nFactoryDeck on http://127.0.0.1:${port}\n`,
    );
  });

  it('reads no session log of its disk, and gives FACTORYDECK_REFRESH_SECONDS as the reload interval', async () => {
    const scratch = await createScratchDatabase();
    const home = await sessionsFolder();
    const cwd = join(await sessionsFolder(), 'app');
    await installFactory(cwd);
    await writeLog(join(home, '.claude', 'projects', 'p', 'session-a.jsonl'), [
      assistant({ uuid: 'a1', at: 0, cwd }, { requestId: 'r1' }),
    ]);
    const { db, close } = createDatabase(scratch.url);
    await db.insert(account).values({
      email: 'ada@example.test',
      name: 'Ada',
      passwordHash: await hashPassword('a long passphrase'),
      role: 'manager',
      createdAt: new Date(),
    });
    await close();
    const port = await freePort();
    const run = start({
      HOME: home,
      DATABASE_URL: scratch.url,
      FACTORYDECK_PORT: String(port),
      FACTORYDECK_REFRESH_SECONDS: '42',
    });
    running.push(run);
    try {
      await waitFor(() => run.output().includes('Database schema up to date'));
      const signIn = await fetch(`http://127.0.0.1:${port}/api/auth/sign-in`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'ada@example.test',
          password: 'a long passphrase',
        }),
      });
      expect(signIn.status).toBe(200);
      const cookie =
        (signIn.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
      // real-time-ok: lets the server collect and answer a second time after sign-in; no event marks the end of that work
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const overview: unknown = await (
        await fetch(`http://127.0.0.1:${port}/api/overview?period=all&tz=UTC`, {
          headers: { cookie },
        })
      ).json();
      expect(overview).toMatchObject({
        status: 'ok',
        refreshSeconds: 42,
        overview: { totals: { apiCalls: 0 } },
      });
      expect(overview).not.toHaveProperty('sessionsFolder');
      expect(overview).not.toHaveProperty('updatedAt');
      expect(run.errors()).toBe('');
    } finally {
      run.child.kill();
      await run.exited;
      await scratch.drop();
    }
  }, 20_000);
});
