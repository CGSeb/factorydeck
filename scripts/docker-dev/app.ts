import { type Server, type Socket, connect, createServer } from 'node:net';

export const PUBLISHED_PORTS = [5173, 4318, 6006] as const;

export const INSTALL = [
  'install',
  '--frozen-lockfile',
  '--prefer-offline',
  '--ignore-scripts',
  '--config.confirm-modules-purge=false',
];

export function forwarderPort(port: number): number {
  return port + 10_000;
}

export const DATABASE_HOST = 'db:5432';

export interface Owner {
  uid: number;
  gid: number;
}

type Environment = Record<string, string | undefined>;

function required(env: Environment, name: string): string {
  const value = env[name] ?? '';
  if (value === '') throw new Error(`Set ${name} in .env.`);
  return value;
}

export function databaseUrl(env: Environment): string {
  const user = encodeURIComponent(required(env, 'POSTGRES_USER'));
  const password = encodeURIComponent(required(env, 'POSTGRES_PASSWORD'));
  const database = encodeURIComponent(required(env, 'POSTGRES_DB'));
  return `postgresql://${user}:${password}@${DATABASE_HOST}/${database}`;
}

export function childEnvironment(env: Environment): Environment {
  return {
    ...env,
    DATABASE_URL: databaseUrl(env),
    pnpm_config_ignore_scripts: 'true',
  };
}

export function childIdentity(
  owner: Owner,
  currentUid: number,
): Owner | undefined {
  return currentUid === 0 && owner.uid !== 0 ? owner : undefined;
}

function pipeTo(client: Socket, port: number, host: string): void {
  const upstream = connect(port, host);
  const close = (): void => {
    client.destroy();
    upstream.destroy();
  };
  for (const socket of [client, upstream]) {
    socket.once('error', close);
    socket.once('close', close);
  }
  client.pipe(upstream).pipe(client);
}

export function forward(
  listen: { host: string; port: number },
  target: { host: string; port: number },
): Promise<Server> {
  const server = createServer((client) => {
    pipeTo(client, target.port, target.host);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(listen.port, listen.host, () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}
