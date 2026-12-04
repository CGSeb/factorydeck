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
import { describe, expect, it } from 'vitest';

const script = readFile(
  path.resolve(import.meta.dirname, 'runner-entrypoint.sh'),
  'utf8',
);

const noDaemon =
  'No Docker daemon in this runner: projects whose checks need their own services cannot run here.\n';
const privileged = '000001ffffffffff';
const unprivileged = '00000000a80425fb';

const stubs: Record<string, string> = {
  id: 'echo 0',
  setpriv: [
    'echo "setpriv $*" >> "$FAKE/calls"',
    'while [ "$1" != -- ]; do shift; done',
    'shift',
    'exec "$@"',
  ].join('\n'),
  factorydeck: [
    'echo "factorydeck $* HOME=$HOME" >> "$FAKE/calls"',
    'if [ -n "${FAKE_RUNNER_WAIT:-}" ]; then',
    '  trap \'echo "runner stopped" >> "$FAKE/calls"; exit 0\' TERM',
    '  touch "$FAKE/runner-started"',
    '  while :; do sleep 0.05; done',
    'fi',
    'exit "${FAKE_RUNNER_EXIT:-0}"',
  ].join('\n'),
  dockerd: [
    'echo "dockerd $*" >> "$FAKE/calls"',
    'if [ -n "${FAKE_DOCKERD_FAILS:-}" ]; then',
    '  printf "%s\\n\\n  \\n" "$FAKE_DOCKERD_FAILS"',
    '  exit 1',
    'fi',
    'trap \'echo "dockerd stopped" >> "$FAKE/calls"; exit 0\' TERM',
    'if [ -n "${FAKE_DOCKERD_HANGS:-}" ]; then',
    '  echo "$FAKE_DOCKERD_HANGS"',
    '  while :; do sleep 0.05; done',
    'fi',
    'touch "$FAKE/ready"',
    'while :; do sleep 0.05; done',
  ].join('\n'),
  docker: 'test -e "$FAKE/ready"',
};

interface Run {
  code: number | null;
  stdout: string;
  stderr: string;
  calls: string[];
}

async function entrypoint(
  args: string[],
  options: {
    capEff: string;
    env?: Record<string, string>;
    waitSeconds?: number;
    oldLog?: string;
    onStart?: (child: ChildProcess, fake: string) => Promise<void>;
  },
): Promise<Run> {
  const fake = await mkdtemp(path.join(tmpdir(), 'runner-entrypoint-'));
  try {
    const bin = path.join(fake, 'bin');
    await mkdir(bin);
    for (const [name, body] of Object.entries(stubs)) {
      await writeFile(path.join(bin, name), `#!/bin/bash\n${body}\n`, {
        mode: 0o755,
      });
    }
    await writeFile(
      path.join(fake, 'status'),
      `Name:\tbash\nCapInh:\t0000000000000000\nCapEff:\t${options.capEff}\n`,
    );
    await writeFile(path.join(fake, 'calls'), '');
    const copy = (await script)
      .replace(/^status_file=.*$/m, `status_file=${fake}/status`)
      .replace(/^cgroup_root=.*$/m, `cgroup_root=${fake}/cgroup`)
      .replace(/^data_root=.*$/m, `data_root=${fake}/docker`)
      .replace(/^dockerd_log=.*$/m, `dockerd_log=${fake}/log/dockerd.log`)
      .replace(
        /^wait_seconds=.*$/m,
        `wait_seconds=${options.waitSeconds ?? 5}`,
      );
    if (options.oldLog !== undefined) {
      await mkdir(path.join(fake, 'log'));
      await writeFile(path.join(fake, 'log', 'dockerd.log'), options.oldLog);
    }
    await writeFile(path.join(fake, 'entrypoint'), copy, { mode: 0o755 });
    const env: Record<string, string | undefined> = {
      ...process.env,
      PATH: `${bin}:${process.env['PATH'] ?? ''}`,
      FAKE: fake,
      HOME: '/root',
    };
    delete env['DOCKER_HOST'];
    delete env['FACTORYDECK_DOCKER'];
    Object.assign(env, options.env);
    const child = spawn(path.join(fake, 'entrypoint'), args, { env });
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
  } finally {
    await rm(fake, { recursive: true, force: true });
  }
}

async function until(condition: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('Timed out');
}

const asRunner =
  'setpriv --reuid=1000 --regid=1000 --init-groups -- factorydeck runner start';

describe('the runner entry point', () => {
  it('starts dockerd in a privileged container, then the runner as uid 1000, and stops the daemon with the runner exit code', async () => {
    const run = await entrypoint(
      ['https://deck.example.test', '--slots', '2'],
      {
        capEff: privileged,
        env: { FAKE_RUNNER_EXIT: '3' },
      },
    );
    expect(run.code).toBe(3);
    expect(run.stderr).toBe('');
    expect(run.calls).toEqual([
      'dockerd --data-root <fake>/docker --shutdown-timeout 5',
      `${asRunner} https://deck.example.test --slots 2`,
      'factorydeck runner start https://deck.example.test --slots 2 HOME=/home/runner',
      'dockerd stopped',
    ]);
  });

  it('passes a stop signal to the runner first, then stops the daemon', async () => {
    const run = await entrypoint(['https://deck.example.test'], {
      capEff: privileged,
      env: { FAKE_RUNNER_WAIT: '1' },
      onStart: async (child, fake) => {
        await until(() =>
          access(path.join(fake, 'runner-started')).then(
            () => true,
            () => false,
          ),
        );
        child.kill('SIGTERM');
      },
    });
    expect(run.code).toBe(0);
    expect(run.calls.slice(-2)).toEqual(['runner stopped', 'dockerd stopped']);
  });

  it('prints the last error line of a daemon that does not start, cut to 200 characters, and starts the runner', async () => {
    const error = `failed to start daemon: ${'x'.repeat(300)}`;
    const run = await entrypoint(['https://deck.example.test'], {
      capEff: privileged,
      env: { FAKE_DOCKERD_FAILS: error },
    });
    expect(run.code).toBe(0);
    expect(run.stderr).toBe(`Docker did not start: ${error.slice(0, 200)}\n`);
    expect(run.calls.at(-1)).toBe(
      'factorydeck runner start https://deck.example.test HOME=/home/runner',
    );
  });

  it('cuts the last error line to 200 characters, not bytes, in the C locale', async () => {
    const error = `échec : ${'é'.repeat(300)}`;
    const run = await entrypoint(['https://deck.example.test'], {
      capEff: privileged,
      env: { FAKE_DOCKERD_FAILS: error, LC_ALL: 'C' },
    });
    expect(run.stderr).toBe(`Docker did not start: ${error.slice(0, 200)}\n`);
  });

  it('reports only the log of the daemon it started, not the previous one', async () => {
    const run = await entrypoint(['https://deck.example.test'], {
      capEff: privileged,
      env: { FAKE_DOCKERD_FAILS: ' ' },
      oldLog: 'error of the previous start\n',
    });
    expect(run.stderr).toBe('Docker did not start: \n');
  });

  it('stops a daemon that does not answer in time, then starts the runner', async () => {
    const run = await entrypoint(['https://deck.example.test'], {
      capEff: privileged,
      env: { FAKE_DOCKERD_HANGS: 'still waiting for containerd' },
      waitSeconds: 1,
    });
    expect(run.code).toBe(0);
    expect(run.stderr).toBe(
      'Docker did not start: still waiting for containerd\n',
    );
    expect(run.calls).toEqual([
      'dockerd --data-root <fake>/docker --shutdown-timeout 5',
      'dockerd stopped',
      `${asRunner} https://deck.example.test`,
      'factorydeck runner start https://deck.example.test HOME=/home/runner',
    ]);
  });

  it('stops the daemon and starts no runner on a stop signal during the wait', async () => {
    const run = await entrypoint(['https://deck.example.test'], {
      capEff: privileged,
      env: { FAKE_DOCKERD_HANGS: 'starting' },
      onStart: async (child, fake) => {
        await until(async () =>
          (await readFile(path.join(fake, 'calls'), 'utf8')).includes(
            'dockerd',
          ),
        );
        child.kill('SIGTERM');
      },
    });
    expect(run.code).toBe(143);
    expect(run.stderr).toBe('');
    expect(run.calls).toEqual([
      'dockerd --data-root <fake>/docker --shutdown-timeout 5',
      'dockerd stopped',
    ]);
  });

  it.each([
    ['an unprivileged container', unprivileged, {}],
    ['an empty DOCKER_HOST', unprivileged, { DOCKER_HOST: '' }],
    [
      'another FACTORYDECK_DOCKER value',
      unprivileged,
      { FACTORYDECK_DOCKER: 'on' },
    ],
    ['FACTORYDECK_DOCKER=off', privileged, { FACTORYDECK_DOCKER: 'off' }],
    ['FACTORYDECK_DOCKER= Off ', privileged, { FACTORYDECK_DOCKER: ' Off ' }],
  ])(
    'starts no daemon in %s and says so once on stderr',
    async (_case, capEff, env) => {
      const run = await entrypoint(['https://deck.example.test'], {
        capEff,
        env,
      });
      expect(run.code).toBe(0);
      expect(run.stderr).toBe(noDaemon);
      expect(run.calls).toEqual([
        `${asRunner} https://deck.example.test`,
        'factorydeck runner start https://deck.example.test HOME=/home/runner',
      ]);
    },
  );

  it.each([
    [
      'DOCKER_HOST is set',
      ['https://deck.example.test'],
      { DOCKER_HOST: 'tcp://127.0.0.1:2375', FACTORYDECK_DOCKER: 'off' },
    ],
    ['the first argument is --version', ['--version'], {}],
    ['the first argument is --help', ['--help'], {}],
  ])(
    'starts no daemon and prints nothing when %s',
    async (_case, args, env) => {
      const run = await entrypoint(args, { capEff: privileged, env });
      expect(run.code).toBe(0);
      expect(run.stderr).toBe('');
      expect(run.calls).toEqual([
        `${asRunner} ${args.join(' ')}`,
        `factorydeck runner start ${args.join(' ')} HOME=/home/runner`,
      ]);
    },
  );
});
