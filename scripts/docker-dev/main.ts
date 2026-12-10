import { type ChildProcess, spawn } from 'node:child_process';
import {
  appendFileSync,
  chownSync,
  lchownSync,
  readFileSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { constants } from 'node:os';
import { join } from 'node:path';
import {
  PUBLISHED_PORTS,
  type Owner,
  childIdentity,
  databaseUrl,
  forward,
  forwarderPort,
} from './app.ts';

const APP = '/app';
const CHECKOUT = '/checkout';
const PNPM = '/usr/local/bin/pnpm';
const FILE_MODE_MASK = 0o022;
const DEPENDENCY_FOLDERS = ['node_modules', join('cli', 'node_modules')];
const HOME = process.env['HOME'] ?? '/home/dev';
const INSTALL = [
  'install',
  '--frozen-lockfile',
  '--prefer-offline',
  '--ignore-scripts',
  '--config.confirm-modules-purge=false',
];

let child: ChildProcess | undefined;

function ownerOf(path: string): Owner {
  const { uid, gid } = statSync(path);
  return { uid, gid };
}

function own(path: string, owner: Owner): void {
  const stats = statSync(path);
  if (stats.uid === owner.uid && stats.gid === owner.gid) return;
  for (const entry of readdirSync(path, {
    recursive: true,
    encoding: 'utf8',
  })) {
    lchownSync(join(path, entry), owner.uid, owner.gid);
  }
  chownSync(path, owner.uid, owner.gid);
}

function ownMountPoint(path: string, owner: Owner): void {
  const stats = statSync(path, { throwIfNoEntry: false });
  if (
    stats?.isDirectory() &&
    stats.uid === 0 &&
    readdirSync(path).length === 0
  ) {
    chownSync(path, owner.uid, owner.gid);
  }
}

function hasId(file: string, id: number): boolean {
  return readFileSync(file, 'utf8')
    .split('\n')
    .some((line) => line.split(':')[2] === String(id));
}

function addAccount(owner: Owner): void {
  if (!hasId('/etc/group', owner.gid)) {
    appendFileSync('/etc/group', `factorydeck:x:${String(owner.gid)}:\n`);
  }
  if (!hasId('/etc/passwd', owner.uid)) {
    appendFileSync(
      '/etc/passwd',
      `factorydeck:x:${String(owner.uid)}:${String(owner.gid)}::${HOME}:/bin/sh\n`,
    );
  }
}

function prepare(owner: Owner): void {
  addAccount(owner);
  for (const folder of DEPENDENCY_FOLDERS) {
    ownMountPoint(join(CHECKOUT, folder), owner);
    own(join(APP, folder), owner);
  }
  own(HOME, owner);
}

function run(
  args: string[],
  env: NodeJS.ProcessEnv,
  identity: Owner | undefined,
): Promise<number> {
  return new Promise((resolve) => {
    child = spawn(PNPM, args, {
      stdio: 'inherit',
      env,
      ...(identity && { uid: identity.uid, gid: identity.gid }),
    });
    child.once('error', (error) => {
      console.error(error.message);
      child = undefined;
      resolve(1);
    });
    child.once('exit', (code, signal) => {
      child = undefined;
      resolve(code ?? 128 + (signal ? constants.signals[signal] : 0));
    });
  });
}

async function start(
  env: NodeJS.ProcessEnv,
  identity: Owner | undefined,
): Promise<number> {
  if (identity) prepare(identity);
  const installed = await run(INSTALL, env, identity);
  if (installed !== 0) return installed;
  await Promise.all(
    PUBLISHED_PORTS.map((port) =>
      forward(
        { host: '0.0.0.0', port: forwarderPort(port) },
        { host: '127.0.0.1', port },
      ),
    ),
  );
  return run(['dev'], env, identity);
}

for (const signal of ['SIGTERM', 'SIGHUP'] as const) {
  process.on(signal, () => {
    if (child) child.kill(signal);
    else process.exit(128 + constants.signals[signal]);
  });
}
process.on('SIGINT', () => {
  if (!child) process.exit(128 + constants.signals.SIGINT);
});

const [mode, ...args] = process.argv.slice(2);
process.umask(FILE_MODE_MASK);
let env: NodeJS.ProcessEnv;
try {
  env = { ...process.env, DATABASE_URL: databaseUrl(process.env) };
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
const identity = childIdentity(ownerOf(APP), process.getuid?.() ?? -1);
if (mode === 'start') {
  process.exit(await start(env, identity));
} else if (mode === 'pnpm') {
  process.exit(await run(args, env, identity));
} else {
  console.error('Usage: main.ts start | main.ts pnpm <arguments>');
  process.exit(2);
}
