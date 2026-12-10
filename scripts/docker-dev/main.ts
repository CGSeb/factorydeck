import { type ChildProcess, spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import { constants } from 'node:os';
import {
  PUBLISHED_PORTS,
  type Owner,
  childEnvironment,
  childIdentity,
  forward,
  forwarderPort,
} from './app.ts';
import { nodeOwnership, prepare, start } from './start.ts';

const APP = '/app';
const PNPM = '/usr/local/bin/pnpm';
const FILE_MODE_MASK = 0o022;
const LAYOUT = {
  app: APP,
  checkout: '/checkout',
  home: process.env['HOME'] ?? '/home/dev',
  passwd: '/etc/passwd',
  group: '/etc/group',
};
let child: ChildProcess | undefined;

function ownerOf(path: string): Owner {
  const { uid, gid } = statSync(path);
  return { uid, gid };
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
  env = childEnvironment(process.env);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
const identity = childIdentity(ownerOf(APP), process.getuid?.() ?? -1);
if (mode === 'start') {
  process.exit(
    await start(identity, {
      prepare: (owner) => {
        prepare(owner, LAYOUT, nodeOwnership);
      },
      run: (command) => run(command, env, identity),
      forwardPorts: () =>
        Promise.all(
          PUBLISHED_PORTS.map((port) =>
            forward(
              { host: '0.0.0.0', port: forwarderPort(port) },
              { host: '127.0.0.1', port },
            ),
          ),
        ),
    }),
  );
} else if (mode === 'pnpm') {
  process.exit(await run(args, env, identity));
} else {
  console.error('Usage: main.ts start | main.ts pnpm <arguments>');
  process.exit(2);
}
