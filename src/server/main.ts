import {
  type Env,
  loadRootEnvFile,
  removedVariableLines,
  validateEnv,
} from '../config/env.ts';
import { signInSessions } from '../auth/sessions.ts';
import { signInLimit } from '../auth/sign-in-limit.ts';
import { readOffsets } from '../cli-ingest/offsets.ts';
import { storeBatch } from '../cli-ingest/store-batch.ts';
import { cliConnections } from '../cli-login/connections.ts';
import { pendingLogins } from '../cli-login/pending.ts';
import { runnerList } from '../runners/list.ts';
import { dispatchAll } from '../runners/dispatch.ts';
import { jobStore } from '../runners/jobs.ts';
import { answerSource } from '../features/answers.ts';
import { pullRequestSource } from '../features/pull-requests.ts';
import { leaseSweep, SWEEP_INTERVAL_MS } from '../runners/lease.ts';
import { runnerRuns } from '../runners/protocol.ts';
import { runnerHeartbeats } from '../runners/store.ts';
import { runnerTokens } from '../runners/runner-tokens.ts';
import { type Setup, firstManagerSetup } from '../auth/setup.ts';
import { type Database, createDatabase } from '../db/client.ts';
import { listBugs } from '../bugs/query.ts';
import { listFeatures, versionDetailOf } from '../features/query.ts';
import {
  frictionOccurrences,
  frictionOutput,
} from '../frictions/occurrences.ts';
import { frictionStats } from '../frictions/query.ts';
import { markFrictionReport } from '../frictions/mark-report.ts';
import { frictionReport } from '../frictions/report.ts';
import { collect } from '../git-host/collect.ts';
import { collectionStatus } from '../git-host/query.ts';
import { overviewData } from '../overview/kinds.ts';
import { DEFAULT_CONFIG, type WorkflowConfig } from '../roles/config.ts';
import { factoryStatus } from '../projects/remove.ts';
import {
  roleRuleStore,
  withProjectRules,
  workItemRuleStore,
} from '../roles/project-rules.ts';
import { listRoles } from '../roles/query.ts';
import { listSessions, sessionDetail } from '../sessions/query.ts';
import { jobCounts } from '../sidebar/jobs.ts';
import { readyCounts } from '../sidebar/ready.ts';
import { listSkills, skillDetail } from '../skills/query.ts';
import { autonomyStats } from '../stats/autonomy.ts';
import { bugStats } from '../stats/bugs.ts';
import { waitingIssues } from '../stats/waiting.ts';
import { flowStats } from '../stats/flow.ts';
import { qualityStats } from '../stats/quality.ts';
import { teamAccounts } from '../team/accounts.ts';
import { teamCliConnections } from '../team/cli-connections.ts';
import { changeStatus } from '../team/account-status.ts';
import { changeRole } from '../team/change-role.ts';
import { invitations } from '../team/invitations.ts';
import { gitHostTokenStore } from '../team/git-host-token.ts';
import { hostCliRunner } from '../team/host-cli.ts';
import { projectStore } from '../team/projects.ts';
import { type SecretKey, secretKey } from '../team/token-cipher.ts';
import { resetLinks } from '../team/reset-links.ts';
import { type AppOptions, createApp } from './app.ts';
import type { TeamSource } from './team-routes.ts';
import { type CollectLoop, startCollectLoop } from './collect-loop.ts';
import {
  DISPATCH_INTERVAL_MS,
  type DispatchLoop,
  startDispatchLoop,
  thenDispatch,
} from './dispatch-loop.ts';
import { type DatabaseCheck, databaseCheck } from './health.ts';
import { instanceAddress, startLine } from './instance-address.ts';
import { listen } from './listen.ts';
import type { StatsSource } from './stats-routes.ts';
import { applyMigrations, migrateUntilApplied } from './migrations.ts';
import { MIGRATIONS_DIR, UI_DIST_DIR } from './paths.ts';

function startCollection(
  db: Database,
  intervalMinutes: number,
  key: SecretKey,
  collected: () => void,
): CollectLoop {
  return startCollectLoop({
    run: thenDispatch(async () => {
      await collect(db, { secretKey: key });
    }, collected),
    intervalMs: intervalMinutes * 60_000,
    onError: (error) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Git host collection failed: ${message}`);
    },
  });
}

function startDispatch(db: Database): DispatchLoop {
  return startDispatchLoop({
    run: () => dispatchAll(db),
    intervalMs: DISPATCH_INTERVAL_MS,
    onError: (error) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Automatic dispatch failed: ${message}`);
    },
  });
}

function startCollectionAndDispatch(
  db: Database,
  env: Pick<
    Env,
    'FACTORYDECK_COLLECT_INTERVAL_MINUTES' | 'FACTORYDECK_SECRET_KEY'
  >,
): CollectLoop {
  const dispatch = startDispatch(db);
  return startCollection(
    db,
    env.FACTORYDECK_COLLECT_INTERVAL_MINUTES,
    secretKey(env.FACTORYDECK_SECRET_KEY),
    () => void dispatch.trigger(),
  );
}

function teamSource(db: Database): TeamSource {
  return {
    accounts: () => teamAccounts(db),
    changeRole: (request) => changeRole(db, request),
    invitations: invitations(db),
    changeStatus: (request) => changeStatus(db, request),
    resetLink: resetLinks(db).create,
    cliConnections: teamCliConnections(db, cliConnections(db)),
  };
}

function accountSources(
  db: Database,
  env: Pick<Env, 'FACTORYDECK_SECRET_KEY'>,
): Pick<
  AppOptions,
  'team' | 'resets' | 'admin' | 'cli' | 'jobs' | 'answers' | 'pullRequests'
> {
  return {
    team: teamSource(db),
    jobs: jobStore(db),
    answers: answerSource(db, {
      secretKey: secretKey(env.FACTORYDECK_SECRET_KEY),
    }),
    pullRequests: pullRequestSource(db, {
      secretKey: secretKey(env.FACTORYDECK_SECRET_KEY),
    }),
    resets: resetLinks(db),
    admin: {
      projects: projectStore(db),
      roleRules: roleRuleStore(db),
      workItemRules: workItemRuleStore(db),
      gitHostTokens: {
        secretKey: secretKey(env.FACTORYDECK_SECRET_KEY),
        store: gitHostTokenStore(db),
        run: hostCliRunner(),
      },
    },
    cli: {
      logins: pendingLogins(),
      connections: cliConnections(db),
      ingest: (batch, sender) => storeBatch(db, batch, sender),
      offsets: (fileKeys) => readOffsets(db, fileKeys),
      runners: runnerHeartbeats(db),
      runnerRuns: runnerRuns(db),
      runnerTokens: runnerTokens(db),
    },
  };
}

function statsSource(
  db: Database,
  rules: () => Promise<WorkflowConfig>,
): StatsSource {
  return {
    autonomy: (query) => autonomyStats(db, query),
    quality: (query) => qualityStats(db, query),
    frictions: async (query) => frictionStats(db, query, await rules()),
    occurrences: async (query) => frictionOccurrences(db, query, await rules()),
    output: (id) => frictionOutput(db, id),
    report: async (query) => frictionReport(db, query, await rules()),
    markReport: async (query) => markFrictionReport(db, query, await rules()),
    flow: async (query) => flowStats(db, query, await rules()),
    bugs: (query) => bugStats(db, query),
    waiting: (project, kind) => waitingIssues(db, project, kind),
  };
}

function ruledSources(
  db: Database,
  rules: () => Promise<WorkflowConfig>,
  state: { inactiveAfterMinutes: number },
): Pick<AppOptions, 'sessions' | 'roles' | 'features'> {
  return {
    sessions: {
      list: async (query) => listSessions(db, query, state, await rules()),
      detail: async (id) => sessionDetail(db, id, state, await rules()),
    },
    roles: {
      list: async (query) => listRoles(db, query, await rules()),
    },
    features: {
      list: async (query) => listFeatures(db, query, await rules()),
      detail: async (key, query) =>
        versionDetailOf(db, key, query, { config: await rules(), state }),
      bugs: async (query) => listBugs(db, query, await rules()),
    },
  };
}

function startLeaseSweep(
  db: Database,
  checkDatabase: DatabaseCheck,
): CollectLoop {
  return startCollectLoop({
    run: leaseSweep(db, checkDatabase),
    intervalMs: SWEEP_INTERVAL_MS,
    onError: (error) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Run lease sweep failed: ${message}`);
    },
  });
}

async function startSetup(setup: Setup): Promise<void> {
  await setup.start().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Could not check for accounts: ${message}`);
  });
}

async function migrateSchema(
  url: string,
  checkDatabase: DatabaseCheck,
): Promise<number> {
  const result = await migrateUntilApplied({
    apply: () => applyMigrations(url, MIGRATIONS_DIR),
    databaseAnswers: checkDatabase,
    onUnreachable: (message) => {
      console.error(`Database unreachable, migrations pending: ${message}`);
    },
  });
  if (result.status === 'failed') {
    console.error(`Migration failed: ${result.message}`);
    process.exit(1);
  }
  return result.applied;
}

async function main(): Promise<void> {
  loadRootEnvFile();
  const env = validateEnv(process.env);
  const address = instanceAddress(process.env);
  const { db } = createDatabase(env.DATABASE_URL);
  const checkDatabase = databaseCheck(db);
  const rules = () => withProjectRules(db, DEFAULT_CONFIG);
  const stateOptions = {
    inactiveAfterMinutes: env.FACTORYDECK_INACTIVE_AFTER_MINUTES,
  };
  let schemaReady = false;
  const loops: { collection?: CollectLoop; leases?: CollectLoop } = {};
  const setup = firstManagerSetup(db, { log: (line) => console.log(line) });
  const app = createApp({
    checkDatabase,
    schemaReady: () => schemaReady,
    uiDir: UI_DIST_DIR,
    publicUrl: address.publicUrl,
    overview: {
      load: (query) => overviewData(db, query),
      refreshSeconds: env.FACTORYDECK_REFRESH_SECONDS,
    },
    ...ruledSources(db, rules, stateOptions),
    skills: {
      list: (query) => listSkills(db, query),
      detail: (skill, query) => skillDetail(db, skill, query),
    },
    projects: {
      factoryStatus: () => factoryStatus(db),
    },
    gitHost: {
      status: (viewer) => collectionStatus(db, viewer),
      refresh: () => loops.collection?.refresh() ?? Promise.resolve(),
    },
    stats: statsSource(db, rules),
    sidebar: {
      ready: (project) => readyCounts(db, project),
      jobs: (project) => jobCounts(db, project),
    },
    runners: runnerList(db),
    runnerTokens: runnerTokens(db),
    auth: { ...setup, ...signInSessions(db), signInLimit: signInLimit() },
    ...accountSources(db, env),
  });
  for (const line of removedVariableLines(process.env)) console.error(line);
  await listen(app, address.host, env.FACTORYDECK_PORT);
  console.log(startLine(address, env.FACTORYDECK_PORT));
  const applied = await migrateSchema(env.DATABASE_URL, checkDatabase);
  schemaReady = true;
  console.log(`Database schema up to date (${applied} migrations applied).`);
  loops.leases = startLeaseSweep(db, checkDatabase);
  await startSetup(setup);
  loops.collection = startCollectionAndDispatch(db, env);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
