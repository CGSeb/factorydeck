import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  asRunner,
  entrypoint,
  privileged,
  runnerStarted,
  until,
} from './runner-entrypoint-harness.ts';

describe('the wait for the Docker daemon', () => {
  it('keeps its production timing: 30 seconds in all, probes of 2 seconds, a pause of 0.5 second', async () => {
    const script = await readFile(
      path.resolve(import.meta.dirname, 'runner-entrypoint.sh'),
      'utf8',
    );
    expect(script).toMatch(/^wait_seconds=30$/m);
    expect(script).toMatch(/^probe_seconds=2$/m);
    expect(script).toMatch(/^pause_seconds=0\.5$/m);
  });
});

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

  it('passes an interrupt sent to its whole process group, as a TTY does, to the runner once, from its own session', async () => {
    const run = await entrypoint(['https://deck.example.test'], {
      capEff: privileged,
      env: { FAKE_RUNNER_WAIT: '1' },
      ownGroup: true,
      onStart: async (child, fake) => {
        await runnerStarted(fake);
        const sessions = await Promise.all(
          ['runner-sid', 'dockerd-sid'].map(async (file) =>
            Number(await readFile(path.join(fake, file), 'utf8')),
          ),
        );
        expect(sessions).not.toContain(child.pid);
        process.kill(-(child.pid ?? 0), 'SIGINT');
      },
    });
    expect(run.code).toBe(0);
    expect(run.calls.slice(-2)).toEqual(['runner got INT', 'dockerd stopped']);
  });

  it('passes a stop signal to the runner first, then stops the daemon', async () => {
    const run = await entrypoint(['https://deck.example.test'], {
      capEff: privileged,
      env: { FAKE_RUNNER_WAIT: '1' },
      onStart: async (child, fake) => {
        await runnerStarted(fake);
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

  it.each([
    ['docker.pid', 'dockerd'],
    ['docker/containerd/containerd.pid', 'containerd'],
  ])(
    'removes the %s that %s left in an earlier run of the container, and starts the daemon',
    async (file) => {
      const run = await entrypoint(['https://deck.example.test'], {
        capEff: privileged,
        stalePidFiles: [file],
        waitSeconds: 0.5,
      });
      expect(run.stderr).toBe('');
      expect(run.calls).toEqual([
        'dockerd --data-root <fake>/docker --shutdown-timeout 5',
        `${asRunner} https://deck.example.test`,
        'factorydeck runner start https://deck.example.test HOME=/home/runner',
        'dockerd stopped',
      ]);
    },
  );

  it('stops a daemon that does not answer in time, then starts the runner', async () => {
    const run = await entrypoint(['https://deck.example.test'], {
      capEff: privileged,
      env: { FAKE_DOCKERD_HANGS: 'still waiting for containerd' },
      waitSeconds: 0.5,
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
});

describe('the runner entry point with a docker info that never answers', () => {
  const hangs = {
    FAKE_DOCKER_HANGS: '1',
    FAKE_DOCKERD_HANGS: 'socket open, still starting',
  };

  it('gives up within the wait, stops the daemon and starts the runner', async () => {
    const run = await entrypoint(['https://deck.example.test'], {
      capEff: privileged,
      env: hangs,
      waitSeconds: 0.5,
    });
    expect(run.stderr).toBe(
      'Docker did not start: socket open, still starting\n',
    );
    expect(run.calls).toEqual([
      'dockerd --data-root <fake>/docker --shutdown-timeout 5',
      'dockerd stopped',
      `${asRunner} https://deck.example.test`,
      'factorydeck runner start https://deck.example.test HOME=/home/runner',
    ]);
  }, 30_000);

  it('stops the daemon on a stop signal during the wait', async () => {
    let signalled = 0;
    const run = await entrypoint(['https://deck.example.test'], {
      capEff: privileged,
      env: hangs,
      waitSeconds: 30,
      onStart: async (child, fake) => {
        await until(async () =>
          (await readFile(path.join(fake, 'calls'), 'utf8')).includes(
            'dockerd',
          ),
        );
        signalled = Date.now();
        child.kill('SIGTERM');
      },
    });
    // real-time-ok: the entrypoint must stop its children at once on a signal; only elapsed time shows it did not wait out its pause
    expect(Date.now() - signalled).toBeLessThan(10_000);
    expect(run.code).toBe(143);
    expect(run.stderr).toBe('');
    expect(run.calls).toEqual([
      'dockerd --data-root <fake>/docker --shutdown-timeout 5',
      'dockerd stopped',
    ]);
  }, 20_000);
});
