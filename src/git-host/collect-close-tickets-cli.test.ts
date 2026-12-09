import { spawn } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client.ts';
import {
  type FakeGitHostData,
  fakeGitHostCommands,
  fakeGitHostFolder,
} from '../demo/fake-git-host.ts';
import { FAKE_SECRET_KEY } from '../demo/fake-git-host-token.ts';
import { FakeLinearSchema } from '../demo/fake-linear.ts';
import { FAKE_LINEAR_FILE } from '../demo/fake-linear-fetch.ts';
import { EXAMPLE_TICKETS, demoLinear } from '../demo/linear-demo.ts';
import { addDemoProjects, recordDemoRemotes } from '../demo/projects.ts';
import { demoProjectRoot, writeDemoSessions } from '../demo/sessions.ts';
import { SPAWNED_CLI_TIMEOUT_MS } from '../test/git-host.ts';
import { createScratchDatabase } from '../test/postgres.ts';
import { sessionsFolder } from '../test/session-logs.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const TICKET = 'ENG-103';
const HOUR = 3_600_000;

let folder: string;
let linearFile: string;
let operationsLog: string;
let databaseUrl: string;
let drop: () => Promise<void>;
let gh: string;

async function linearData() {
  return FakeLinearSchema.parse(
    JSON.parse(await readFile(linearFile, 'utf8')) as unknown,
  );
}

async function ticketOf() {
  const found = (await linearData()).issues.find(
    ({ identifier }) => identifier === TICKET,
  );
  if (found === undefined) throw new Error(`No ${TICKET}`);
  return found;
}

async function sentOperations(): Promise<string[]> {
  const text = await readFile(operationsLog, 'utf8').catch(() => '');
  return text
    .split('\n')
    .filter((line) => line !== '')
    .map((line) =>
      String((JSON.parse(line) as { operation: string }).operation),
    );
}

function pnpmCollect(): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        '--import',
        pathToFileURL(join(ROOT, 'src', 'demo', 'fake-linear-preload.ts')).href,
        '--import',
        pathToFileURL(join(ROOT, 'src', 'demo', 'fake-jira-preload.ts')).href,
        join(ROOT, 'src', 'git-host', 'cli.ts'),
      ],
      {
        env: {
          ...process.env,
          DATABASE_URL: databaseUrl,
          FACTORYDECK_SECRET_KEY: FAKE_SECRET_KEY,
          [FAKE_LINEAR_FILE]: linearFile,
          PATH: [gh, process.env['PATH'] ?? ''].join(delimiter),
        },
        stdio: ['ignore', 'ignore', 'pipe'],
      },
    );
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.once('error', reject);
    child.once('exit', (code) => {
      resolve({ code, stderr });
    });
  });
}

beforeAll(async () => {
  const now = new Date();
  const scratch = await createScratchDatabase({ linkRoots: false });
  databaseUrl = scratch.url;
  drop = scratch.drop;
  folder = await sessionsFolder();
  const projects = join(folder, 'projects');
  const { db, close } = createDatabase(databaseUrl);
  try {
    await writeDemoSessions(join(folder, 'sessions'), now, projects);
    await recordDemoRemotes(db, projects);
    await addDemoProjects(db, now, projects);
  } finally {
    await close();
  }
  gh = dirname((await fakeGitHostCommands()).github);
  linearFile = join(folder, 'linear.json');
  operationsLog = join(folder, 'linear-operations.log');
  await writeFile(
    linearFile,
    JSON.stringify({ ...demoLinear(now), log: operationsLog }),
  );
  const dataFile = join(
    fakeGitHostFolder(demoProjectRoot(projects, EXAMPLE_TICKETS)),
    'data.json',
  );
  const data = JSON.parse(await readFile(dataFile, 'utf8')) as FakeGitHostData;
  const mergedAt = new Date(now.getTime() - HOUR).toISOString();
  await writeFile(
    dataFile,
    JSON.stringify({
      ...data,
      requests: data.requests.map((request) => ({
        ...request,
        state: 'MERGED',
        mergedAt,
        updatedAt: mergedAt,
      })),
    }),
  );
});

afterAll(async () => {
  await drop();
  await rm(folder, { recursive: true, force: true });
});

describe('pnpm collect on the demo Linear project', () => {
  it(
    'closes the ticket of a merged pull request, and leaves it open once a person reopens it',
    async () => {
      expect((await ticketOf()).state).toBe('In Review');
      const first = await pnpmCollect();
      expect(first).toEqual({ code: 0, stderr: '' });
      const closed = await ticketOf();
      expect(closed.state).toBe('Done');
      expect((await sentOperations()).at(-1)).toBe('FactoryDeckIssueState');

      const closedAt = Date.parse(closed.history.at(-1)?.createdAt ?? '');
      const reopenedAt = new Date(closedAt + 60_000).toISOString();
      const data = await linearData();
      await writeFile(
        linearFile,
        JSON.stringify({
          ...data,
          issues: data.issues.map((issue) =>
            issue.identifier === TICKET
              ? {
                  ...issue,
                  state: 'In Review',
                  updatedAt: reopenedAt,
                  history: [
                    ...issue.history,
                    { createdAt: reopenedAt, from: 'Done', to: 'In Review' },
                  ],
                }
              : issue,
          ),
        }),
      );
      await writeFile(operationsLog, '');
      const second = await pnpmCollect();
      expect(second).toEqual({ code: 0, stderr: '' });
      expect((await ticketOf()).state).toBe('In Review');
      const sent = await sentOperations();
      expect(sent).toContain('FactoryDeckIssues');
      expect(sent).not.toContain('FactoryDeckIssueState');
    },
    SPAWNED_CLI_TIMEOUT_MS * 2,
  );
});
