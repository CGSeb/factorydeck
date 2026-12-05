import { type ChildProcess, spawn } from 'node:child_process';
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const script = readFile(
  path.resolve(import.meta.dirname, 'runner-entrypoint.sh'),
  'utf8',
);

export const noDaemon =
  'No Docker daemon in this runner: projects whose checks need their own services cannot run here.\n';
export const privileged = '000001ffffffffff';
export const unprivileged = '00000000a80425fb';

const waitingRunner = [
  'const fs = require("node:fs");',
  'const log = (line) => fs.appendFileSync(`${process.env.FAKE}/calls`, `${line}\\n`);',
  'process.on("SIGTERM", () => { log("runner stopped"); process.exit(0); });',
  'process.on("SIGINT", () => { log("runner got INT"); setTimeout(() => process.exit(0), 300); });',
  'fs.writeFileSync(`${process.env.FAKE}/runner-started`, "");',
  'setInterval(() => {}, 1000);',
].join(' ');

const stubs: Record<string, string> = {
  id: 'echo 0',
  'factorydeck-runner-start': 'exec factorydeck runner start "$@"',
  setpriv: [
    'echo "setpriv $*" >> "$FAKE/calls"',
    'while [ "$1" != -- ]; do shift; done',
    'shift',
    'exec "$@"',
  ].join('\n'),
  factorydeck: [
    'echo "factorydeck $* HOME=$HOME" >> "$FAKE/calls"',
    'ps -o sid= -p $$ | tr -d " " > "$FAKE/runner-sid"',
    'if [ -n "${FAKE_RUNNER_WAIT:-}" ]; then',
    `  exec node -e '${waitingRunner}'`,
    'fi',
    'exit "${FAKE_RUNNER_EXIT:-0}"',
  ].join('\n'),
  dockerd: [
    'trap \'echo "dockerd stopped" >> "$FAKE/calls"; exit 0\' TERM',
    'echo "dockerd $*" >> "$FAKE/calls"',
    'ps -o sid= -p $$ | tr -d " " > "$FAKE/dockerd-sid"',
    'pid_file="$FAKE/run/docker.pid"',
    'if [ -f "$pid_file" ] && kill -0 "$(cat "$pid_file")" 2>/dev/null; then',
    '  echo "failed to start daemon, ensure docker is not running or delete $pid_file: process with PID $(cat "$pid_file") is still running"',
    '  exit 1',
    'fi',
    'containerd_pid_file="$FAKE/run/docker/containerd/containerd.pid"',
    'if [ -f "$containerd_pid_file" ] && kill -0 "$(cat "$containerd_pid_file")" 2>/dev/null; then',
    '  echo "libcontainerd: containerd is still running"',
    '  while :; do sleep 0.05; done',
    'fi',
    'if [ -n "${FAKE_DOCKERD_FAILS:-}" ]; then',
    '  printf "%s\\n\\n  \\n" "$FAKE_DOCKERD_FAILS"',
    '  exit 1',
    'fi',
    'if [ -n "${FAKE_DOCKERD_HANGS:-}" ]; then',
    '  echo "$FAKE_DOCKERD_HANGS"',
    '  while :; do sleep 0.05; done',
    'fi',
    'touch "$FAKE/ready"',
    'while :; do sleep 0.05; done',
  ].join('\n'),
  docker: [
    '[ -z "${FAKE_DOCKER_HANGS:-}" ] || exec sleep 1000',
    'test -e "$FAKE/ready"',
  ].join('\n'),
};

interface Run {
  code: number | null;
  stdout: string;
  stderr: string;
  calls: string[];
}

interface Options {
  capEff: string;
  env?: Record<string, string>;
  waitSeconds?: number;
  probeSeconds?: number;
  pauseSeconds?: number;
  oldLog?: string;
  stalePidFiles?: string[];
  ownGroup?: boolean;
  onStart?: (child: ChildProcess, fake: string) => Promise<void>;
}

async function writeStubs(fake: string): Promise<string> {
  const bin = path.join(fake, 'bin');
  await mkdir(bin);
  for (const [name, body] of Object.entries(stubs)) {
    await writeFile(path.join(bin, name), `#!/bin/bash\n${body}\n`, {
      mode: 0o755,
    });
  }
  return bin;
}

async function writeEntrypoint(fake: string, options: Options): Promise<void> {
  await writeFile(
    path.join(fake, 'status'),
    `Name:\tbash\nCapInh:\t0000000000000000\nCapEff:\t${options.capEff}\n`,
  );
  await writeFile(path.join(fake, 'calls'), '');
  if (options.oldLog !== undefined) {
    await mkdir(path.join(fake, 'log'));
    await writeFile(path.join(fake, 'log', 'dockerd.log'), options.oldLog);
  }
  for (const file of options.stalePidFiles ?? []) {
    const stale = path.join(fake, 'run', file);
    await mkdir(path.dirname(stale), { recursive: true });
    await writeFile(stale, `${process.pid}\n`);
  }
  const copy = (await script)
    .replace(/^status_file=.*$/m, `status_file=${fake}/status`)
    .replace(/^cgroup_root=.*$/m, `cgroup_root=${fake}/cgroup`)
    .replace(/^data_root=.*$/m, `data_root=${fake}/docker`)
    .replace(/^run_root=.*$/m, `run_root=${fake}/run`)
    .replace(/^dockerd_log=.*$/m, `dockerd_log=${fake}/log/dockerd.log`)
    .replace(/^wait_seconds=.*$/m, `wait_seconds=${options.waitSeconds ?? 5}`)
    .replace(
      /^probe_seconds=.*$/m,
      `probe_seconds=${options.probeSeconds ?? 0.2}`,
    )
    .replace(
      /^pause_seconds=.*$/m,
      `pause_seconds=${options.pauseSeconds ?? 0.02}`,
    );
  await writeFile(path.join(fake, 'entrypoint'), copy, { mode: 0o755 });
}

function environment(
  fake: string,
  bin: string,
  options: Options,
): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = {
    ...process.env,
    PATH: `${bin}:${process.env['PATH'] ?? ''}`,
    FAKE: fake,
    HOME: '/root',
  };
  delete env['DOCKER_HOST'];
  delete env['FACTORYDECK_DOCKER'];
  return Object.assign(env, options.env);
}

async function run(
  fake: string,
  args: string[],
  options: Options,
): Promise<Run> {
  const bin = await writeStubs(fake);
  await writeEntrypoint(fake, options);
  const child = spawn(path.join(fake, 'entrypoint'), args, {
    env: environment(fake, bin, options),
    detached: options.ownGroup ?? false,
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
  const exited = new Promise<number | null>((resolve) =>
    child.on('close', resolve),
  );
  await options.onStart?.(child, fake);
  const code = await exited;
  const calls = (await readFile(path.join(fake, 'calls'), 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map((line) => line.replaceAll(fake, '<fake>'));
  return { code, stdout, stderr, calls };
}

export async function entrypoint(
  args: string[],
  options: Options,
): Promise<Run> {
  const fake = await mkdtemp(path.join(tmpdir(), 'runner-entrypoint-'));
  try {
    return await run(fake, args, options);
  } finally {
    await rm(fake, { recursive: true, force: true });
  }
}

export async function until(condition: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('Timed out');
}

export async function runnerStarted(fake: string): Promise<void> {
  await until(() =>
    access(path.join(fake, 'runner-started')).then(
      () => true,
      () => false,
    ),
  );
}

const setpriv = 'setpriv --reuid=1000 --regid=1000 --init-groups --';
export const asRunner = `${setpriv} factorydeck-runner-start`;
export const runnerOnly = `${setpriv} factorydeck runner start`;
