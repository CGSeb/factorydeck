import { type ChildProcess, spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type FakeServer, startFakeServer } from './test/fake-server.ts';
import { assistantLine } from './test/push-fixtures.ts';

const MAIN = path.join(import.meta.dirname, 'main.ts');
const WSL_PRELOAD = pathToFileURL(
  path.join(import.meta.dirname, 'test', 'wsl-preload.ts'),
).href;

let root: string;
let server: FakeServer;

interface Exited {
  code: number | null;
  stdout: string;
  stderr: string;
}

const NO_DOCKER = 'unix:///nonexistent/docker.sock';

const NO_WINDOWS_PROFILE = '#!/bin/sh\necho %USERPROFILE%\n';

function start(
  argv: string[],
  home: string,
  input: 'ignore' | 'pipe' = 'ignore',
  nodeArgs: string[] = [],
): ChildProcess {
  return spawn(process.execPath, [...nodeArgs, MAIN, ...argv], {
    cwd: root,
    env: {
      PATH: path.join(root, 'bin'),
      HOME: root,
      FACTORYDECK_CLI_HOME: home,
      DOCKER_HOST: NO_DOCKER,
    },
    stdio: [input, 'pipe', 'pipe'],
  });
}

function exited(
  child: ChildProcess,
  onOut?: (text: string) => void,
): Promise<Exited> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    child.stdout?.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk;
      onOut?.(stdout);
    });
    child.stderr?.setEncoding('utf8').on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'factorydeck-main-'));
  await mkdir(path.join(root, 'bin'));
  await writeFile(path.join(root, 'bin', 'cmd.exe'), NO_WINDOWS_PROFILE, {
    mode: 0o755,
  });
  server = await startFakeServer();
});

afterEach(async () => {
  await server.close();
  await rm(root, { recursive: true, force: true });
});

describe('the factorydeck command', () => {
  it('runs from the TypeScript sources and prints its help', async () => {
    const result = await exited(start(['--help'], 'home'));
    expect(result.code).toBe(0);
    expect(result.stdout.split('\n')[0]).toBe(
      'Usage: factorydeck <command> [options]',
    );
    expect(result.stderr).toBe('');
  });

  it('resolves a relative FACTORYDECK_CLI_HOME from the current folder', async () => {
    await mkdir(path.join(root, 'relative-home'));
    await writeFile(path.join(root, 'relative-home', 'credentials.json'), '{');
    const result = await exited(start(['status'], 'relative-home'));
    expect(result).toEqual({
      code: 1,
      stdout: '',
      stderr: `Could not read ${path.join(root, 'relative-home', 'credentials.json')}.\n`,
    });
  });

  it('reads no session log outside its folder under WSL', async () => {
    const result = await exited(
      start(['push'], 'home', 'ignore', ['--import', WSL_PRELOAD]),
    );
    expect(result).toEqual({
      code: 0,
      stdout: 'No factory project has a dashboard.url.\n',
      stderr: '',
    });
  });

  it('exits 130 on Ctrl-C and saves nothing', async () => {
    server.route('POST /api/cli/login', [
      {
        status: 200,
        body: {
          deviceCode: 'd',
          userCode: 'WDJB-MJHT',
          verificationUrl: `${server.origin}/cli?code=WDJB-MJHT`,
          expiresIn: 600,
          interval: 5,
        },
      },
    ]);
    const child = start(['login', server.origin], path.join(root, 'home'));
    const result = await exited(child, (text) => {
      if (text.includes('check the code')) child.kill('SIGINT');
    });
    expect(result.stdout).toBe(
      `Open ${server.origin}/cli?code=WDJB-MJHT and check the code WDJB-MJHT.\n`,
    );
    expect(result.code).toBe(130);
    expect(await readdir(root)).not.toContain('home');
  });

  it('returns from push --hook without waiting for the push it starts in the background', async () => {
    const home = path.join(root, 'home');
    const project = path.join(root, 'work', 'project');
    await mkdir(path.join(project, 'docs', 'agents'), { recursive: true });
    await writeFile(
      path.join(project, 'docs', 'agents', 'factory.yml'),
      `version: 2\ndashboard:\n  url: ${server.origin}\n`,
    );
    const sessions = path.join(root, '.claude', 'projects', '-work');
    await mkdir(sessions, { recursive: true });
    await writeFile(
      path.join(sessions, 'session.jsonl'),
      assistantLine(project, 'request-1'),
    );
    await mkdir(home, { recursive: true });
    await writeFile(
      path.join(home, 'credentials.json'),
      JSON.stringify({
        version: 1,
        servers: {
          [server.origin]: {
            token: 'fdk_a',
            account: {
              id: 7,
              email: 'ada@example.test',
              name: 'Ada',
              role: 'dev',
            },
            machine: 'build-box',
            loggedInAt: '2026-01-02T03:04:05.000Z',
          },
        },
      }),
    );
    await writeFile(
      path.join(home, 'state.json'),
      JSON.stringify({
        version: 1,
        servers: {},
        projects: {
          [project]: { dashboardOrigin: server.origin, remote: null },
        },
        lastPush: null,
        pendingSince: null,
      }),
    );
    server.route('GET /api/cli/version', () => 'hang');
    const child = start(
      ['push', '--hook', '--server', server.origin, '{"type":"x"}'],
      home,
      'pipe',
    );
    child.stdin?.end('{"hook_event_name":"Stop"}\n');
    // real-time-ok: a guard that fails the test when the hook hangs instead of exiting; it never delays a passing run
    const outcome = await Promise.race([
      exited(child),
      new Promise<'waited'>((resolve) =>
        setTimeout(() => resolve('waited'), 10_000),
      ),
    ]);
    expect(outcome).toEqual({ code: 0, stdout: '', stderr: '' });
    await expect
      .poll(() => server.received.map((request) => request.path), {
        timeout: 10_000,
      })
      .toContain('/api/cli/version');
    await server.close();
    await expect
      .poll(
        async () =>
          (await readdir(home)).includes('push.lock') ||
          !/"finishedAt":"/.test(
            await readFile(path.join(home, 'state.json'), 'utf8'),
          ),
        { timeout: 10_000 },
      )
      .toBe(false);
  }, 30_000);

  describe('runner start', () => {
    async function loggedIn(): Promise<string> {
      const home = path.join(root, 'home');
      await mkdir(home, { recursive: true });
      const entry = {
        token: 'fdk_a',
        account: { id: 7, email: 'ada@example.test', name: 'Ada', role: 'dev' },
        machine: 'build-box',
        loggedInAt: '2026-01-02T03:04:05.000Z',
      };
      await writeFile(
        path.join(home, 'credentials.json'),
        JSON.stringify({ version: 1, servers: { [server.origin]: entry } }),
      );
      return home;
    }

    it.each(['SIGTERM', 'SIGINT'] as const)(
      'stops on %s while waiting for the next heartbeat and exits 0 at once',
      async (signal) => {
        server.route('POST /api/cli/runner/heartbeat', [
          { status: 200, body: { runnerId: 1, heartbeatSeconds: 300 } },
        ]);
        const child = start(['runner', 'start'], await loggedIn());
        const began = performance.now();
        let sent = false;
        const result = await exited(child, (text) => {
          if (sent || !text.includes('Waiting for jobs.')) return;
          sent = true;
          child.kill(signal);
        });
        // real-time-ok: the runner must stop at once while it waits for the next heartbeat; only elapsed time shows it did not wait for it
        expect(performance.now() - began).toBeLessThan(10_000);
        expect(result).toEqual({
          code: 0,
          stdout: [
            `Runner build-box connected to ${server.origin}`,
            'Agents: none · Slots: 1',
            'Waiting for jobs.',
            'Runner stopped.',
            '',
          ].join('\n'),
          stderr:
            'A runner lets coding agents run every command without asking for permission. Run it only in a container or a virtual machine.\n',
        });
        expect(server.received).toHaveLength(1);
      },
      30_000,
    );

    it('abandons a heartbeat still waiting for its answer on SIGTERM', async () => {
      server.route('POST /api/cli/runner/heartbeat', () => {
        child.kill('SIGTERM');
        return 'hang';
      });
      const child = start(['runner', 'start'], await loggedIn());
      const result = await exited(child);
      expect(result.code).toBe(0);
      expect(result.stdout).toBe('Runner stopped.\n');
      expect(server.received).toHaveLength(1);
    });
  });
});
