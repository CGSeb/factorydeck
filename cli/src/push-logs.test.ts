import { execFileSync } from 'node:child_process';
import {
  appendFile,
  mkdir,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execCommand } from './exec.ts';
import {
  type FakeDashboard,
  sentThreads,
  startFakeDashboard,
} from './test/fake-dashboard.ts';
import {
  type FakeContext,
  fakeContext,
  removeContext,
  runIn,
} from './test/fake-context.ts';
import {
  type Project,
  assistantLine,
  makeProject,
  saveToken,
  statePath,
  writeSession,
} from './test/push-fixtures.ts';

function git(cwd: string, ...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args],
    { cwd, stdio: 'ignore' },
  );
}

let context: FakeContext;
let dashboard: FakeDashboard;
let shop: Project;

beforeEach(async () => {
  context = await fakeContext();
  dashboard = await startFakeDashboard();
  await saveToken(context, { [dashboard.origin]: dashboard.token });
  shop = await makeProject(context, 'shop', { dashboard: dashboard.origin });
});

afterEach(async () => {
  await dashboard.close();
  await removeContext(context);
});

async function writeLines(file: string, text: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await appendFile(file, text);
}

describe('the logs factorydeck push reads', () => {
  it('counts a session of a worktree or a sub-folder for the main repository', async () => {
    const root = await realpath(shop.root);
    const worktree = path.join(path.dirname(root), 'shop-feature');
    const folder = path.join(root, 'src');
    await mkdir(folder);
    git(root, 'commit', '-q', '--allow-empty', '-m', 'init');
    git(root, 'worktree', 'add', '-q', worktree);
    await writeSession(context, 'in-worktree', worktree, ['r1']);
    await writeSession(context, 'in-folder', folder, ['r2']);

    expect((await runIn(context, ['push'])).code).toBe(0);
    expect(
      sentThreads(dashboard)
        .map((thread) => `${thread.sessionId} ${String(thread.remote)}`)
        .sort((a, b) => a.localeCompare(b)),
    ).toEqual([
      'in-folder https://github.com/acme/shop',
      'in-worktree https://github.com/acme/shop',
    ]);
    const state = JSON.parse(await readFile(statePath(context), 'utf8')) as {
      projects: Record<string, unknown>;
    };
    expect(Object.keys(state.projects)).toEqual([root]);
  });

  it('reads the Windows home under WSL, sends the larger copy of a log and maps Windows folders', async () => {
    const windows = path.join(context.homedir, 'windows');
    context.platform = 'linux';
    context.procVersion = () => 'Linux version 6.6 microsoft-standard-WSL2';
    context.exec = (command, args, cwd) => {
      if (command === 'cmd.exe') return Promise.resolve('C:\\Users\\dev\r\n');
      if (command === 'wslpath') return Promise.resolve(`${windows}\n`);
      return execCommand(command, args, cwd);
    };
    await writeSession(context, 's-dup', shop.root, ['r1']);
    const copy = path.join(windows, '.claude', 'projects', '-w', 's-dup.jsonl');
    await writeLines(
      copy,
      assistantLine(shop.root, 'r1') + assistantLine(shop.root, 'r2'),
    );
    const gone = '/mnt/z/factorydeck-test-gone';
    await mkdir(context.home, { recursive: true });
    await writeFile(
      statePath(context),
      JSON.stringify({
        version: 1,
        servers: {},
        projects: {
          [gone]: {
            dashboardOrigin: dashboard.origin,
            remote: 'github.com/acme/old',
          },
        },
        lastPush: null,
      }),
    );
    await writeLines(
      path.join(windows, '.claude', 'projects', '-z', 's-win.jsonl'),
      assistantLine('Z:\\factorydeck-test-gone', 'r3'),
    );
    const ran = await runIn(context, ['push']);
    expect(ran.stdout).toEqual([
      `${dashboard.origin}: 2 sessions, 3 API calls, 0 frictions sent.`,
    ]);
    const threads = sentThreads(dashboard);
    expect(threads.find((t) => t.sessionId === 's-dup')?.readTo).toBe(
      (await stat(copy)).size,
    );
    expect(threads.find((t) => t.sessionId === 's-win')?.remote).toBe(
      'https://github.com/acme/old',
    );
  });

  it('finds cmd.exe under /mnt/c with a minimal PATH, and skips a missing Windows home', async () => {
    const windows = path.join(context.homedir, 'windows');
    context.platform = 'linux';
    context.procVersion = () => 'Linux version 6.6 microsoft-standard-WSL2';
    const asked: string[] = [];
    let profile: string | undefined = 'C:\\Users\\dev\r\n';
    context.exec = (command, args, cwd) => {
      asked.push(command);
      if (command === '/mnt/c/Windows/System32/cmd.exe') {
        return Promise.resolve(profile);
      }
      if (command === 'cmd.exe') return Promise.resolve(undefined);
      if (command === 'wslpath') return Promise.resolve(`${windows}\n`);
      return execCommand(command, args, cwd);
    };
    await writeSession(context, 's-1', shop.root, ['r1']);
    await writeLines(
      path.join(windows, '.claude', 'projects', '-w', 's-win.jsonl'),
      assistantLine(shop.root, 'r2'),
    );
    const ran = await runIn(context, ['push']);
    expect(asked.slice(0, 3)).toEqual([
      'cmd.exe',
      '/mnt/c/Windows/System32/cmd.exe',
      'wslpath',
    ]);
    expect(ran.stdout).toEqual([
      `${dashboard.origin}: 2 sessions, 2 API calls, 0 frictions sent.`,
    ]);
    profile = undefined;
    await writeSession(context, 's-2', shop.root, ['r3']);
    expect((await runIn(context, ['push'])).stdout).toEqual([
      `${dashboard.origin}: 1 sessions, 1 API calls, 0 frictions sent.`,
    ]);
  });

  it('keeps sending a project whose folder is gone, with the dashboard and remote it had', async () => {
    const log = await writeSession(context, 's-1', shop.root, ['r1']);
    await runIn(context, ['push']);
    await rm(shop.root, { recursive: true, force: true });
    await writeSession(context, 's-1', shop.root, ['r2']);
    const ran = await runIn(context, ['push']);
    expect(ran.stdout).toEqual([
      `${dashboard.origin}: 1 sessions, 1 API calls, 0 frictions sent.`,
    ]);
    expect(sentThreads(dashboard).at(-1)).toMatchObject({
      remote: 'https://github.com/acme/shop',
      readTo: (await stat(log)).size,
    });
  });

  it('skips the sessions of a gone folder it never sent', async () => {
    await writeSession(context, 's-1', path.join(context.homedir, 'nowhere'), [
      'r1',
    ]);
    expect((await runIn(context, ['push'])).stdout).toEqual([
      'No factory project has a dashboard.url.',
    ]);
  });

  it('sends a project without origin with a null remote, and honours CLAUDE_PROJECTS_DIR', async () => {
    const local = await makeProject(context, 'local', {
      dashboard: dashboard.origin,
      remote: null,
    });
    context.env['CLAUDE_PROJECTS_DIR'] = '~/elsewhere';
    const file = path.join(context.homedir, 'elsewhere', '-l', 's-9.jsonl');
    await writeLines(file, assistantLine(local.root, 'r1'));
    await writeSession(context, 's-ignored', shop.root, ['r2']);
    const ran = await runIn(context, ['push']);
    expect(ran.code).toBe(0);
    expect(sentThreads(dashboard).map((t) => [t.sessionId, t.remote])).toEqual([
      ['s-9', null],
    ]);
  });

  it('sends a sub-agent log with its meta file', async () => {
    const main = await writeSession(context, 's-1', shop.root, ['r1']);
    const folder = path.join(path.dirname(main), 's-1', 'subagents');
    await writeLines(
      path.join(folder, 'agent-a1.jsonl'),
      assistantLine(shop.root, 'r2'),
    );
    await writeFile(
      path.join(folder, 'agent-a1.meta.json'),
      JSON.stringify({ agentType: 'reviewer', description: 'Review it' }),
    );
    await runIn(context, ['push']);
    const subAgent = sentThreads(dashboard).find(
      (t) => t.fileKey === 'claude-code/s-1/a1',
    );
    expect(subAgent?.subAgent).toMatchObject({ agentType: 'reviewer' });
  });

  it('skips a line over 20 MB and sends the lines around it', async () => {
    const log = await writeSession(context, 's-1', shop.root, ['r1']);
    const huge = `${JSON.stringify({ type: 'user', text: 'x'.repeat(21 * 1024 * 1024) })}\n`;
    await appendFile(log, huge);
    await writeSession(context, 's-1', shop.root, ['r2']);
    const ran = await runIn(context, ['push']);
    expect(ran.stdout).toEqual([
      `${dashboard.origin}: 1 sessions, 2 API calls, 0 frictions sent.`,
    ]);
    const threads = sentThreads(dashboard);
    expect(threads.length).toBeGreaterThanOrEqual(3);
    expect(threads.at(-1)?.readTo).toBe((await stat(log)).size);
    expect(threads.map((t) => t.from).slice(1)).toEqual(
      threads.map((t) => t.readTo).slice(0, -1),
    );
  }, 30_000);
});
