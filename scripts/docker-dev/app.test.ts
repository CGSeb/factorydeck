import { readFile } from 'node:fs/promises';
import { type AddressInfo, type Server, connect, createServer } from 'node:net';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { validateEnv } from '../../src/config/env.ts';
import {
  DATABASE_HOST,
  INSTALL,
  PUBLISHED_PORTS,
  childIdentity,
  databaseUrl,
  forward,
  forwarderPort,
} from './app.ts';

const root = path.resolve(import.meta.dirname, '..', '..');

interface Service {
  build?: { context: string; dockerfile: string };
  restart?: string;
  init?: boolean;
  depends_on?: Record<string, { condition: string }>;
  environment: Record<string, string>;
  ports: string[];
  volumes: string[];
}

async function compose(): Promise<{
  services: { db: Service; app: Service };
  volumes: Record<string, unknown>;
}> {
  return parse(
    await readFile(path.join(root, 'docker-compose.yml'), 'utf8'),
  ) as never;
}

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers
      .splice(0)
      .map((server) => new Promise((resolve) => server.close(resolve))),
  );
});

function portOf(server: Server): number {
  return (server.address() as AddressInfo).port;
}

async function echoServer(): Promise<Server> {
  const server = createServer((socket) => socket.pipe(socket));
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  return server;
}

async function closedPort(): Promise<number> {
  const server = await echoServer();
  const port = portOf(server);
  await new Promise((resolve) => server.close(resolve));
  servers.splice(servers.indexOf(server), 1);
  return port;
}

async function forwarder(targetPort: number): Promise<number> {
  const server = await forward(
    { host: '127.0.0.1', port: 0 },
    { host: '127.0.0.1', port: targetPort },
  );
  servers.push(server);
  return portOf(server);
}

function exchange(port: number, message: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1');
    let received = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      received += chunk;
      if (received.length >= message.length) socket.end();
    });
    socket.on('error', reject);
    socket.on('close', () => resolve(received));
    socket.write(message);
  });
}

describe('the database URL of the app service', () => {
  const env = {
    POSTGRES_USER: 'deck user',
    POSTGRES_PASSWORD: 'p@ss:w/rd#50%',
    POSTGRES_DB: 'deck/db',
  };

  it('points to the database service with each part percent-encoded', () => {
    const url = new URL(databaseUrl(env));
    expect(url.protocol).toBe('postgresql:');
    expect(url.host).toBe(DATABASE_HOST);
    expect(decodeURIComponent(url.username)).toBe('deck user');
    expect(decodeURIComponent(url.password)).toBe('p@ss:w/rd#50%');
    expect(decodeURIComponent(url.pathname.slice(1))).toBe('deck/db');
  });

  it('is a DATABASE_URL the server accepts', () => {
    expect(validateEnv({ DATABASE_URL: databaseUrl(env) }).DATABASE_URL).toBe(
      databaseUrl(env),
    );
  });

  it.each(['POSTGRES_USER', 'POSTGRES_PASSWORD', 'POSTGRES_DB'])(
    'names %s when it is missing or empty',
    (name) => {
      expect(() => databaseUrl({ ...env, [name]: undefined })).toThrow(
        `Set ${name} in .env.`,
      );
      expect(() => databaseUrl({ ...env, [name]: '' })).toThrow(
        `Set ${name} in .env.`,
      );
    },
  );
});

describe('the identity of the commands the container runs', () => {
  it('is the owner of the checkout when the container runs as root', () => {
    expect(childIdentity({ uid: 1000, gid: 1001 }, 0)).toEqual({
      uid: 1000,
      gid: 1001,
    });
  });

  it('stays root when root owns the checkout', () => {
    expect(childIdentity({ uid: 0, gid: 0 }, 0)).toBeUndefined();
  });

  it('stays the user already running the command', () => {
    expect(childIdentity({ uid: 1000, gid: 1000 }, 1000)).toBeUndefined();
  });
});

describe('the port forwarder', () => {
  it('relays a connection to the target and its answer back', async () => {
    const target = await echoServer();
    const port = await forwarder(portOf(target));
    await expect(exchange(port, 'hello through the forwarder')).resolves.toBe(
      'hello through the forwarder',
    );
  });

  it('closes the connection when nothing listens on the target', async () => {
    const port = await forwarder(await closedPort());
    await expect(exchange(port, 'anyone?')).resolves.toBe('');
  });

  it('fails when its own port is taken', async () => {
    const taken = await echoServer();
    await expect(
      forward(
        { host: '127.0.0.1', port: portOf(taken) },
        { host: '127.0.0.1', port: portOf(taken) },
      ),
    ).rejects.toThrow('EADDRINUSE');
  });
});

describe('the app service of docker-compose.yml', () => {
  it('publishes each port on 127.0.0.1 of the machine, through its forwarder', async () => {
    const { app } = (await compose()).services;
    expect(app.ports).toEqual(
      PUBLISHED_PORTS.map(
        (port) => `127.0.0.1:${String(port)}:${String(forwarderPort(port))}`,
      ),
    );
  });

  it('starts once the database is healthy and restarts like it', async () => {
    const { app, db } = (await compose()).services;
    expect(app.depends_on).toEqual({ db: { condition: 'service_healthy' } });
    expect(app.restart).toBe('unless-stopped');
    expect(app.restart).toBe(db.restart);
    expect(app.init).toBe(true);
  });

  it('builds its URL from the database variables, the password required as for the database', async () => {
    const { app, db } = (await compose()).services;
    expect(app.environment).toEqual(db.environment);
    expect(app.environment).not.toHaveProperty('DATABASE_URL');
  });

  it('keeps the dependencies of the container out of the checkout', async () => {
    const { services, volumes } = await compose();
    expect(services.app.volumes).toEqual(
      expect.arrayContaining([
        '.:/app',
        'node-modules:/app/node_modules',
        'cli-node-modules:/app/cli/node_modules',
      ]),
    );
    expect(Object.keys(volumes)).toEqual(
      expect.arrayContaining(['db-data', 'node-modules', 'cli-node-modules']),
    );
  });
});

describe('the dependency install at each start', () => {
  it('installs the locked versions and runs no install script, so no git hook', () => {
    expect(INSTALL.slice(0, 2)).toEqual(['install', '--frozen-lockfile']);
    expect(INSTALL).toContain('--ignore-scripts');
  });
});

describe('Dockerfile.dev', () => {
  it.each(['GH_VERSION', 'GLAB_VERSION'])(
    'pins the same %s as the instance image',
    async (name) => {
      const pinned = async (file: string) =>
        new RegExp(`^ARG ${name}=(\\S+)$`, 'm').exec(
          await readFile(path.join(root, file), 'utf8'),
        )?.[1];
      const instance = await pinned('Dockerfile');
      expect(instance).toBeDefined();
      expect(await pinned('Dockerfile.dev')).toBe(instance);
    },
  );
});

describe('pnpm db:up', () => {
  it('starts the database service only', async () => {
    const { scripts } = JSON.parse(
      await readFile(path.join(root, 'package.json'), 'utf8'),
    ) as { scripts: Record<string, string> };
    expect(scripts['db:up']).toBe('docker compose up -d --wait db');
    expect(scripts['db:down']).toBe('docker compose down');
  });
});
