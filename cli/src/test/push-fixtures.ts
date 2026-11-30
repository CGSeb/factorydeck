import { execFileSync } from 'node:child_process';
import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FakeContext } from './fake-context.ts';

export interface Project {
  root: string;
  factoryFile: string;
}

export interface ProjectOptions {
  dashboard?: string | null;
  factoryYaml?: string;
  remote?: string | null;
}

function git(cwd: string, args: string[]): void {
  execFileSync('git', args, { cwd, stdio: 'ignore' });
}

export async function makeProject(
  context: FakeContext,
  name: string,
  options: ProjectOptions = {},
): Promise<Project> {
  const root = path.join(context.homedir, 'work', name);
  await mkdir(path.join(root, 'docs', 'agents'), { recursive: true });
  git(root, ['init', '-q']);
  const remote =
    options.remote === undefined
      ? `git@github.com:acme/${name}.git`
      : options.remote;
  if (remote !== null) git(root, ['remote', 'add', 'origin', remote]);
  const factoryFile = path.join(root, 'docs', 'agents', 'factory.yml');
  const yaml =
    options.factoryYaml ??
    (options.dashboard === null
      ? 'version: 2\n'
      : `version: 2\ndashboard:\n  url: ${options.dashboard ?? ''}\n`);
  await writeFile(factoryFile, yaml);
  return { root, factoryFile };
}

export function claudeFolder(context: FakeContext): string {
  return path.join(context.homedir, '.claude', 'projects');
}

export function codexFolder(context: FakeContext): string {
  return path.join(context.homedir, '.codex', 'sessions');
}

let clock = 0;

function at(): string {
  clock += 1;
  return new Date(Date.UTC(2026, 2, 1, 9, 0, clock)).toISOString();
}

export function assistantLine(cwd: string, requestId: string): string {
  return `${JSON.stringify({
    type: 'assistant',
    uuid: `u-${requestId}`,
    timestamp: at(),
    cwd,
    gitBranch: 'main',
    requestId,
    message: {
      model: 'claude-test-1',
      content: [{ type: 'text', text: 'Done.' }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 10, output_tokens: 5 },
    },
  })}\n`;
}

export function sessionLog(context: FakeContext, sessionId: string): string {
  return path.join(claudeFolder(context), '-work', `${sessionId}.jsonl`);
}

export async function writeSession(
  context: FakeContext,
  sessionId: string,
  cwd: string,
  requests: string[],
): Promise<string> {
  const file = sessionLog(context, sessionId);
  await mkdir(path.dirname(file), { recursive: true });
  const lines = requests.map((id) => assistantLine(cwd, id)).join('');
  await appendFile(file, lines);
  return file;
}

export async function writeCodexRollout(
  context: FakeContext,
  id: string,
  cwd: string,
): Promise<string> {
  const file = path.join(
    codexFolder(context),
    '2026',
    '03',
    '01',
    `rollout-2026-03-01T09-00-00-${id}.jsonl`,
  );
  await mkdir(path.dirname(file), { recursive: true });
  const lines = [
    { timestamp: at(), type: 'session_meta', payload: { id, cwd } },
    {
      timestamp: at(),
      type: 'event_msg',
      payload: { type: 'user_message', message: 'Hello' },
    },
  ];
  await writeFile(
    file,
    lines.map((line) => `${JSON.stringify(line)}\n`).join(''),
  );
  return file;
}

export async function saveToken(
  context: FakeContext,
  servers: Record<string, string>,
): Promise<void> {
  const entries = Object.fromEntries(
    Object.entries(servers).map(([origin, token]) => [
      origin,
      {
        token,
        account: { id: 7, email: 'ada@example.test', name: 'Ada', role: 'dev' },
        machine: 'test-laptop',
        loggedInAt: '2026-01-02T03:04:05.000Z',
      },
    ]),
  );
  await mkdir(context.home, { recursive: true });
  await writeFile(
    context.credentials,
    JSON.stringify({ version: 1, servers: entries }),
  );
}

export function statePath(context: FakeContext): string {
  return path.join(context.home, 'state.json');
}
