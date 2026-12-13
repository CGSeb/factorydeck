import { spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { loadRootEnvFile, validateEnv } from '../src/config/env.ts';
import { createDatabase } from '../src/db/client.ts';
import { createDemoManager, demoSignInLine } from '../src/demo/account.ts';
import {
  FAKE_SECRET_KEY,
  fakeCollection as fakeGitHostCollection,
} from '../src/demo/fake-git-host-token.ts';
import {
  DEMO_LINEAR,
  DEMO_LINEAR_KEY,
  fakeLinear,
} from '../src/demo/fake-linear.ts';
import {
  DEMO_JIRA,
  DEMO_JIRA_EMAIL,
  DEMO_JIRA_SITE,
  DEMO_JIRA_TOKEN,
  fakeJira,
} from '../src/demo/fake-jira.ts';
import { demoJira } from '../src/demo/jira-demo.ts';
import { demoLinear } from '../src/demo/linear-demo.ts';
import { addDemoJobs } from '../src/demo/jobs.ts';
import { addDemoProjects, recordDemoRemotes } from '../src/demo/projects.ts';
import { addDemoRunners } from '../src/demo/runners.ts';
import { addDemoGithubApp } from '../src/demo/github-app.ts';
import { DEMO_MACHINE, pushDemoSessions } from '../src/demo/push.ts';
import { writeDemoCodexSessions } from '../src/demo/codex-sessions.ts';
import {
  EXAMPLE_APP,
  demoProjectRoot,
  writeDemoSessions,
} from '../src/demo/sessions.ts';
import { collect, collectSummary } from '../src/git-host/collect.ts';
import { localOnly } from './local-only.ts';

const ROOT = join(import.meta.dirname, '..');

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '4318' },
    'no-factory': { type: 'boolean', default: false },
    'no-projects': { type: 'boolean', default: false },
    'no-github-app': { type: 'boolean', default: false },
  },
});

const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error(`--port must be a port number, not ${values.port}`);
}
const DATABASE = `factorydeck_demo_${String(port)}`;

loadRootEnvFile();
const env = validateEnv(process.env);

const admin = new pg.Client({ connectionString: env.DATABASE_URL });
await admin.connect();
await admin.query(`drop database if exists ${DATABASE} with (force)`);
await admin.query(`create database ${DATABASE}`);
await admin.end();

const url = new URL(env.DATABASE_URL);
url.pathname = `/${DATABASE}`;
const demoUrl = url.toString();

const folder = join(tmpdir(), `factorydeck-demo-sessions-${String(port)}`);
const projects = join(tmpdir(), `factorydeck-demo-projects-${String(port)}`);
const codexFolder = join(tmpdir(), `factorydeck-demo-codex-${String(port)}`);
await rm(folder, { recursive: true, force: true });
await rm(projects, { recursive: true, force: true });
await rm(codexFolder, { recursive: true, force: true });
const now = new Date();
await writeDemoSessions(folder, now, projects, {
  factory: !values['no-factory'],
});
await writeDemoCodexSessions(
  codexFolder,
  now,
  demoProjectRoot(projects, EXAMPLE_APP),
);

const fakeCollection = await fakeGitHostCollection();
const { db, close } = createDatabase(demoUrl);
try {
  await migrate(db, { migrationsFolder: join(ROOT, 'drizzle') });
  const manager = await createDemoManager(db, now);
  console.log(demoSignInLine());
  await recordDemoRemotes(db, projects);
  if (!values['no-projects']) {
    await addDemoProjects(db, now, projects);
    await addDemoJobs(db, now);
  }
  await addDemoRunners(db, now, manager);
  if (!values['no-github-app']) {
    await addDemoGithubApp(
      db,
      Buffer.from(FAKE_SECRET_KEY, 'base64'),
      manager,
      now,
    );
  }
  if (!values['no-factory']) {
    const sent = await pushDemoSessions(
      db,
      { claude: folder, codex: codexFolder, projects },
      manager,
    );
    console.log(
      `Sent ${String(sent.sessions)} sessions and ${String(sent.apiCalls)} API calls from ${DEMO_MACHINE}.`,
    );
  }
  console.log(
    collectSummary(
      await collect(db, {
        ...fakeCollection,
        linear: fakeLinear(demoLinear(now)),
        jira: fakeJira(demoJira(now), () => now),
      }),
    ).join('\n'),
  );
} finally {
  await close();
}

console.log(
  `Fake Jira: site ${DEMO_JIRA_SITE}, email ${DEMO_JIRA_EMAIL}, token ${DEMO_JIRA_TOKEN}, projects ${DEMO_JIRA.projects.map(({ key }) => key).join(' and ')}.`,
);
console.log(
  `Fake Linear: key ${DEMO_LINEAR_KEY}, workspace ${DEMO_LINEAR.organization.urlKey}, teams ${DEMO_LINEAR.teams.map(({ key }) => key).join(' and ')}.`,
);

const server = spawn(
  process.execPath,
  [
    '--import',
    pathToFileURL(join(ROOT, 'src', 'demo', 'fake-linear-preload.ts')).href,
    '--import',
    pathToFileURL(join(ROOT, 'src', 'demo', 'fake-github-app-preload.ts')).href,
    '--import',
    pathToFileURL(join(ROOT, 'src', 'demo', 'fake-jira-preload.ts')).href,
    '--import',
    pathToFileURL(join(ROOT, 'src', 'demo', 'cli-latest-preload.ts')).href,
    join(ROOT, 'src', 'server', 'main.ts'),
  ],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      ...localOnly(process.env),
      DATABASE_URL: demoUrl,
      FACTORYDECK_PORT: String(port),
      FACTORYDECK_SECRET_KEY: FAKE_SECRET_KEY,
      FACTORYDECK_CLI_UPDATE_CHECK: 'off',
      PATH: [
        dirname(fakeCollection.hostCli.commands.github),
        process.env['PATH'] ?? '',
      ].join(delimiter),
    },
  },
);
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.kill(signal));
}
server.once('exit', (code) => {
  process.exitCode = code ?? 0;
});
