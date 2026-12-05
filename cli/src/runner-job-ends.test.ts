import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  REMOTE,
  RUN,
  acceptRuns,
  claims,
  completed,
  fakeClaude,
  jobTest,
  line,
  makeRemote,
  repoOf,
  start,
  stop,
  text,
} from './test/job-fixtures.ts';
import { commitTo } from './test/remote-fixtures.ts';

const t = jobTest();

function gitIn(repo: string, args: string[]): string {
  return execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
}

describe('factorydeck runner start: how a run ends', () => {
  it('fails a run whose agent exits with another code, with the last text as result', async () => {
    await makeRemote(t);
    await fakeClaude(t, `${text('Could not finish.')}\nexit 3`);
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    expect(await completed(t)).toEqual({
      outcome: 'failed',
      exitCode: 3,
      result: 'Could not finish.',
      failure: 'Claude Code exited with code 3',
    });
    expect((await stop(t)).stdout).toContain(
      '#12 widgets (build): failed: Claude Code exited with code 3',
    );
  });

  it("starts a push to the runner's instance when a run ends, even a failed one", async () => {
    await makeRemote(t);
    await fakeClaude(t, `${text('Could not finish.')}\nexit 1`);
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await completed(t);
    await stop(t);
    expect(t.context.started).toEqual([
      ['push', '--background', '--server', t.server.origin],
    ]);
  });

  it('adds the last line of standard error, unless an error result said why', async () => {
    await makeRemote(t);
    await fakeClaude(
      t,
      [
        'if [ "$FACTORYDECK_RUN_ID" = 42 ]; then',
        line({ type: 'result', subtype: 'error_max_turns', is_error: true }),
        'fi',
        'echo "Not logged in" >&2',
        'echo "" >&2',
        'exit 1',
      ].join('\n'),
    );
    claims(t, [RUN, { ...RUN, id: 42 }]);
    acceptRuns(t, 41, 42);
    void start(t);
    expect(((await completed(t, 41)) as { failure: string }).failure).toBe(
      'Claude Code exited with code 1: Not logged in',
    );
    expect(((await completed(t, 42)) as { failure: string }).failure).toBe(
      'Claude Code exited with code 1',
    );
  });

  it('fails an agent killed by a signal the runner did not send, with its name', async () => {
    await makeRemote(t);
    await fakeClaude(t, `${text('Half way')}\nkill -TERM $$`);
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    expect(await completed(t)).toEqual({
      outcome: 'failed',
      exitCode: null,
      result: 'Half way',
      failure: 'Claude Code was stopped by SIGTERM',
    });
  });

  it('completes a run when its agent exits, stopping what it left running', async () => {
    await makeRemote(t);
    // real-time-ok: a program left running in the background that writes late proves the run stopped it; only a real delay can show it did not write
    await fakeClaude(
      t,
      `(sleep 30; echo late > "$FAKE_DIR/late") &\n${text('Bye')}\nexit 0`,
    );
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    expect(((await completed(t)) as { outcome: string }).outcome).toBe(
      'succeeded',
    );
    await expect(readFile(path.join(t.fake, 'late'))).rejects.toThrow('ENOENT');
  });

  it('fails a job whose agent has no adapter, without touching the workspace', async () => {
    claims(t, [{ ...RUN, agent: 'gemini-cli' }]);
    acceptRuns(t);
    void start(t);
    expect(await completed(t)).toEqual({
      outcome: 'failed',
      exitCode: null,
      result: null,
      failure: 'No adapter for gemini-cli',
    });
    await expect(
      readdir(path.dirname(path.dirname(repoOf(t)))),
    ).rejects.toThrow('ENOENT');
  });

  it('fails a run whose agent cannot be started', async () => {
    t.context.env = {
      ...t.context.env,
      PATH: (t.context.env['PATH'] ?? '')
        .split(path.delimiter)
        .filter((dir) => dir === t.bin || !existsSync(path.join(dir, 'claude')))
        .join(path.delimiter),
    };
    await makeRemote(t);
    claims(t, [RUN]);
    acceptRuns(t);
    t.server.route('POST /api/cli/runner/heartbeat', () => {
      void rm(path.join(t.bin, 'claude'), { force: true });
      return { status: 200, body: { heartbeatSeconds: 30 } };
    });
    void start(t);
    const completion = (await completed(t)) as { failure: string };
    expect(completion.failure).toBe(
      'Could not start Claude Code: spawn claude ENOENT',
    );
  });

  it('fails a run whose clone fails, leaving no repo folder', async () => {
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    const completion = (await completed(t)) as {
      outcome: string;
      failure: string;
    };
    expect(completion.outcome).toBe('failed');
    expect(completion.failure).toMatch(
      new RegExp(
        `^Could not update ${REMOTE.replaceAll('.', '\\.')}: fatal: .+`,
      ),
    );
    expect(await readdir(path.dirname(repoOf(t)))).toEqual(['clones.json']);
  });

  it('fails a run whose project folder cannot be made, and goes on', async () => {
    await makeRemote(t);
    await mkdir(t.context.home, { recursive: true });
    await writeFile(path.join(t.context.home, 'runner'), 'a file');
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    const completion = (await completed(t)) as { failure: string };
    expect(completion.failure).toMatch(
      new RegExp(`^Could not update ${REMOTE.replaceAll('.', '\\.')}: ENOTDIR`),
    );
    const ran = await stop(t);
    expect(ran.code).toBe(0);
    expect(ran.stdout.at(-1)).toBe('Runner stopped.');
  });

  it('removes the temporary folder a killed clone left before cloning again', async () => {
    await makeRemote(t);
    const left = path.join(path.dirname(repoOf(t)), '.repo-0123456789ab');
    await mkdir(left, { recursive: true });
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    expect(((await completed(t)) as { outcome: string }).outcome).toBe(
      'succeeded',
    );
    expect(await readdir(path.dirname(repoOf(t)))).toEqual([
      'clones.json',
      'repo',
    ]);
  });

  it('fails a run whose repo folder is not a clone, deleting nothing', async () => {
    await makeRemote(t);
    await mkdir(repoOf(t), { recursive: true });
    await writeFile(path.join(repoOf(t), 'keep.txt'), 'mine');
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    const completion = (await completed(t)) as { failure: string };
    expect(completion.failure).toBe(
      `Could not update ${REMOTE}: widgets folder is not a clone`,
    );
    expect(await readFile(path.join(repoOf(t), 'keep.txt'), 'utf8')).toBe(
      'mine',
    );
  });
});

describe('factorydeck runner start: the clone of a project', () => {
  it('follows a changed remote, new commits and the default branch, resetting local changes', async () => {
    const work = await makeRemote(t);
    await makeRemote(t, 'acme/gadgets', 'trunk');
    claims(t, [
      RUN,
      {
        ...RUN,
        id: 42,
        project: { slug: 'widgets', remote: 'git.example.test/acme/gadgets' },
      },
    ]);
    acceptRuns(t, 41, 42);
    t.server.route('POST /api/cli/runner/runs/41/complete', () => {
      commitTo(t, work, 'second.txt');
      return { status: 200, body: {} };
    });
    await fakeClaude(t, 'echo dirty >> README.md\nexit 0');
    void start(t);
    await completed(t, 41);
    const repo = repoOf(t);
    expect(gitIn(repo, ['remote', 'get-url', 'origin'])).toBe(
      `https://${REMOTE}.git`,
    );
    await completed(t, 42);
    expect(gitIn(repo, ['remote', 'get-url', 'origin'])).toBe(
      'https://git.example.test/acme/gadgets.git',
    );
    expect(gitIn(repo, ['branch', '--show-current'])).toBe('trunk');
    expect(gitIn(repo, ['rev-parse', 'HEAD'])).toBe(
      gitIn(repo, ['rev-parse', 'origin/trunk']),
    );
    expect(await readFile(path.join(repo, 'README.md'), 'utf8')).toBe(
      '# acme/gadgets\ndirty\n',
    );
  });

  it('updates an existing clone to the latest commit of the default branch', async () => {
    const work = await makeRemote(t);
    claims(t, [RUN, { ...RUN, id: 42 }]);
    acceptRuns(t, 41, 42);
    t.server.route('POST /api/cli/runner/runs/41/complete', () => {
      commitTo(t, work, 'second.txt');
      return { status: 200, body: {} };
    });
    await fakeClaude(t, 'echo dirty >> README.md\nexit 0');
    void start(t);
    await completed(t, 42);
    const repo = repoOf(t);
    expect(gitIn(repo, ['log', '--format=%s', '-1', 'origin/main'])).toBe(
      'second.txt',
    );
    expect(gitIn(repo, ['status', '--porcelain'])).toBe('M README.md');
    expect(gitIn(repo, ['rev-parse', 'HEAD'])).toBe(
      gitIn(repo, ['rev-parse', 'origin/main']),
    );
  });
});
