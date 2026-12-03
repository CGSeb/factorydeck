import { execFile } from 'node:child_process';
import { type AddressInfo, type Server, createServer } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { postgresUrl } from '../src/test/postgres-url.ts';
import {
  INVALID_URL,
  MISSING_URL,
  pingDatabase,
  pingTarget,
} from './db-ping.ts';

const SCRIPT = join(import.meta.dirname, 'db-ping.ts');
const PASSWORD = 'synthetic-Secret-42';

const servers: Server[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
        }),
    ),
  );
});

async function listen() {
  const server = createServer((socket) => socket.resume());
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  return server;
}

async function closedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
  return port;
}

function withLogin(url: string, user: string, password: string): string {
  const parsed = new URL(url);
  parsed.username = user;
  parsed.password = password;
  return parsed.toString();
}

async function runScript(databaseUrl: string) {
  try {
    const { stdout, stderr } = await promisify(execFile)(
      process.execPath,
      [SCRIPT],
      { env: { ...process.env, DATABASE_URL: databaseUrl } },
    );
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failed = error as { code: number; stdout: string; stderr: string };
    return { code: failed.code, stdout: failed.stdout, stderr: failed.stderr };
  }
}

describe('pingDatabase', () => {
  it('answers nothing when the server runs select 1', async () => {
    expect(await pingDatabase(postgresUrl())).toBeUndefined();
  });

  it('names the host and port of a refused connection, without the password', async () => {
    const port = await closedPort();
    const url = `postgresql://factory:${PASSWORD}@127.0.0.1:${port}/checks`;
    const line = await pingDatabase(url);
    expect(line).toMatch(
      new RegExp(`^PostgreSQL at 127\\.0\\.0\\.1:${port} does not answer: .+`),
    );
    expect(line).not.toContain(PASSWORD);
    expect(line).not.toContain(url);
    expect(line).not.toContain('\n');
  });

  it('reports a refused login without the password', async () => {
    const url = withLogin(postgresUrl(), 'factory_ping_no_such_role', PASSWORD);
    const { hostname, port } = new URL(url);
    const line = await pingDatabase(url);
    expect(line).toMatch(
      new RegExp(
        `^PostgreSQL at ${hostname}:${port || 5432} does not answer: `,
      ),
    );
    expect(line).not.toContain(PASSWORD);
  });

  it('gives up when the server does not answer in time', async () => {
    const server = await listen();
    const { port } = server.address() as AddressInfo;
    const started = Date.now();
    const line = await pingDatabase(
      `postgresql://factory:${PASSWORD}@127.0.0.1:${port}/checks`,
      300,
    );
    expect(Date.now() - started).toBeLessThan(2000);
    expect(line).toMatch(
      new RegExp(`^PostgreSQL at 127\\.0\\.0\\.1:${port} does not answer: `),
    );
    expect(line).not.toContain(PASSWORD);
  });

  it.each([
    ['postgresql:///checks', 'localhost', '5432'],
    [
      'postgres://factory@db.example.invalid/checks',
      'db.example.invalid',
      '5432',
    ],
    ['postgresql://u@127.0.0.1:5999/x?host=127.0.0.3', '127.0.0.3', '5999'],
    [
      'postgresql://u:p@/checks?host=/var/run/postgresql',
      '/var/run/postgresql',
      '5432',
    ],
    ['postgresql://u@[::1]:5999/checks', '[::1]', '5999'],
  ])('shows the host and port the driver uses for %s', (url, host, port) => {
    vi.stubEnv('PGHOST', '');
    vi.stubEnv('PGPORT', '');
    expect(pingTarget(url)).toMatchObject({ host, port });
  });

  it('shows PGHOST and PGPORT when the URL leaves out the host and port', () => {
    vi.stubEnv('PGHOST', '127.0.0.2');
    vi.stubEnv('PGPORT', '5998');
    expect(pingTarget('postgresql:///checks')).toMatchObject({
      host: '127.0.0.2',
      port: '5998',
    });
  });

  it('reports a password with an invalid percent sequence like any other', async () => {
    const port = await closedPort();
    const line = await pingDatabase(
      `postgresql://factory:%zz${PASSWORD}@127.0.0.1:${port}/checks`,
    );
    expect(line).toMatch(
      new RegExp(`^PostgreSQL at 127\\.0\\.0\\.1:${port} does not answer: `),
    );
    expect(line).not.toContain(PASSWORD);
  });

  it.each([undefined, '', '  '])(
    'asks for DATABASE_URL when it is %j',
    async (url) => {
      expect(await pingDatabase(url)).toBe(MISSING_URL);
    },
  );

  it.each([
    'not a url',
    `mysql://factory:${PASSWORD}@127.0.0.1:3306/checks`,
    `https://factory:${PASSWORD}@example.invalid/checks`,
    `postgresql//factory:${PASSWORD}@127.0.0.1/checks`,
  ])('refuses %s without printing it', async (url) => {
    const line = await pingDatabase(url);
    expect(line).toBe(INVALID_URL);
    expect(line).not.toContain(PASSWORD);
  });
});

describe('pnpm db:ping', () => {
  it('exits 0 printing nothing when the server answers', async () => {
    expect(await runScript(postgresUrl())).toEqual({
      code: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('exits 1 with one line on stderr when it does not', async () => {
    const port = await closedPort();
    const result = await runScript(
      `postgresql://factory:${PASSWORD}@127.0.0.1:${port}/checks`,
    );
    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(
      new RegExp(
        `^PostgreSQL at 127\\.0\\.0\\.1:${port} does not answer: [^\\n]+\\n$`,
      ),
    );
    expect(result.stderr).not.toContain(PASSWORD);
  });

  it('prints only its line when the URL asks for SSL', async () => {
    const port = await closedPort();
    const result = await runScript(
      `postgresql://factory:${PASSWORD}@127.0.0.1:${port}/checks?sslmode=require`,
    );
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(
      new RegExp(
        `^PostgreSQL at 127\\.0\\.0\\.1:${port} does not answer: [^\\n]+\\n$`,
      ),
    );
  });

  it('refuses an invalid URL from the environment', async () => {
    const result = await runScript(`not a url ${PASSWORD}`);
    expect(result).toEqual({ code: 1, stdout: '', stderr: `${INVALID_URL}\n` });
  });
});
