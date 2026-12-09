import { spawn } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createDatabase } from '../db/client.ts';
import { gitHostProject, project } from '../db/schema.ts';
import {
  type FakeGitHostData,
  fakeGitHostCommands,
  fakeGitHostFolder,
} from '../demo/fake-git-host.ts';
import { FAKE_SECRET_KEY } from '../demo/fake-git-host-token.ts';
import { FakeJiraSchema } from '../demo/fake-jira.ts';
import { FAKE_JIRA_FILE } from '../demo/fake-jira-fetch.ts';
import {
  DEMO_JIRA_UNCLOSABLE,
  EXAMPLE_JIRA,
  demoJira,
} from '../demo/jira-demo.ts';
import { addDemoProjects, recordDemoRemotes } from '../demo/projects.ts';
import { demoProjectRoot, writeDemoSessions } from '../demo/sessions.ts';
import { SPAWNED_CLI_TIMEOUT_MS } from '../test/git-host.ts';
import { createScratchDatabase } from '../test/postgres.ts';
import { sessionsFolder } from '../test/session-logs.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const TICKET = 'ABC-12';
const HOUR = 3_600_000;

let folder: string;
let jiraFile: string;
let requestsLog: string;
let databaseUrl: string;
let drop: () => Promise<void>;
let gh: string;

async function statusOf(key: string): Promise<string | undefined> {
  const data = FakeJiraSchema.parse(
    JSON.parse(await readFile(jiraFile, 'utf8')) as unknown,
  );
  return data.tickets.find((ticket) => ticket.key === key)?.status;
}

async function sentRequests(): Promise<string[]> {
  const text = await readFile(requestsLog, 'utf8').catch(() => '');
  return text
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const { method, path } = JSON.parse(line) as {
        method: string;
        path: string;
      };
      return `${method} ${path}`;
    });
}

async function unclosed(): Promise<string[] | undefined> {
  const { db, close } = createDatabase(databaseUrl);
  try {
    const [row] = await db
      .select({ unclosed: gitHostProject.trackerUnclosed })
      .from(project)
      .innerJoin(gitHostProject, eq(gitHostProject.remote, project.remote))
      .where(eq(project.slug, EXAMPLE_JIRA));
    return row?.unclosed;
  } finally {
    await close();
  }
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
          [FAKE_JIRA_FILE]: jiraFile,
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
  jiraFile = join(folder, 'jira.json');
  requestsLog = join(folder, 'jira-requests.log');
  await writeFile(
    jiraFile,
    JSON.stringify({ ...demoJira(now), log: requestsLog }),
  );
  const dataFile = join(
    fakeGitHostFolder(demoProjectRoot(projects, EXAMPLE_JIRA)),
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

describe('pnpm collect on the demo Jira project', () => {
  it(
    'closes the ticket of a merged pull request, and lists the one its workflow cannot close',
    async () => {
      expect(await statusOf(TICKET)).toBe('Ready for agent');
      expect(await pnpmCollect()).toEqual({ code: 0, stderr: '' });
      expect(await statusOf(TICKET)).toBe('Done');
      expect(await statusOf(DEMO_JIRA_UNCLOSABLE)).toBe('In Review');
      expect(await sentRequests()).toEqual(
        expect.arrayContaining([
          `GET /rest/api/3/issue/${DEMO_JIRA_UNCLOSABLE}`,
          `GET /rest/api/3/issue/${TICKET}`,
          `POST /rest/api/3/issue/${TICKET}/transitions`,
        ]),
      );
      expect(await sentRequests()).not.toContain(
        `POST /rest/api/3/issue/${DEMO_JIRA_UNCLOSABLE}/transitions`,
      );
      expect(await unclosed()).toEqual([DEMO_JIRA_UNCLOSABLE]);
    },
    SPAWNED_CLI_TIMEOUT_MS * 2,
  );
});
