import {
  type Env,
  loadRootEnvFile,
  removedVariableLines,
  validateEnv,
} from '../config/env.ts';
import { signInSessions } from '../auth/sessions.ts';
import { signInLimit } from '../auth/sign-in-limit.ts';
import { runnerList } from '../runners/list.ts';
import { serverCliLatest } from '../runners/cli-latest.ts';
import { dispatchAll } from '../runners/dispatch.ts';
import { leaseSweep, SWEEP_INTERVAL_MS } from '../runners/lease.ts';
import { runnerTokens } from '../runners/runner-tokens.ts';
import { type Setup, firstManagerSetup } from '../auth/setup.ts';
import { type Database, createDatabase } from '../db/client.ts';
import { listBugs } from '../bugs/query.ts';
import { listFeatures, versionDetailOf } from '../features/query.ts';
import { type CollectOptions, collect } from '../git-host/collect.ts';
import {
  type GithubAppTokens,
  githubAppTokens,
} from '../github-app/service.ts';
import { collectionStatus } from '../git-host/query.ts';
import { overviewData } from '../overview/kinds.ts';
import { DEFAULT_CONFIG, type WorkflowConfig } from '../roles/config.ts';
import { factoryStatus } from '../projects/remove.ts';
import { withProjectRules } from '../roles/project-rules.ts';
import { listRoles } from '../roles/query.ts';
import { listSessions, sessionDetail } from '../sessions/query.ts';
import { jobCounts } from '../sidebar/jobs.ts';
import { yourMoveCount } from '../sidebar/your-move.ts';
import { readyCounts } from '../sidebar/ready.ts';
import { listSkills, skillDetail } from '../skills/query.ts';
import { deliveries } from '../notifications/deliver.ts';
import {
  type DeliveryLoop,
  startDeliveryLoop,
} from '../notifications/delivery-loop.ts';
import { defaultSender } from '../notifications/send.ts';
import { type SecretKey, secretKey } from '../team/token-cipher.ts';
import { accountSources } from './account-sources.ts';
import { type AppOptions, createApp } from './app.ts';
import { statsSource } from './stats-source.ts';
import { type CollectLoop, startCollectLoop } from './collect-loop.ts';
import {
  DISPATCH_INTERVAL_MS,
  type DispatchLoop,
  startDispatchLoop,
  thenDispatch,
} from './dispatch-loop.ts';
import { type DatabaseCheck, databaseCheck } from './health.ts';
import {
  type InstanceAddress,
  instanceAddress,
  listenAndAnnounce,
} from './instance-address.ts';
import { applyMigrations, migrateUntilApplied } from './migrations.ts';
import { MIGRATIONS_DIR, UI_DIST_DIR } from './paths.ts';

function startCollection(
  db: Database,
  intervalMinutes: number,
  options: Pick<CollectOptions, 'secretKey' | 'githubApp'>,
  collected: () => void,
): CollectLoop {
  return startCollectLoop({
    run: thenDispatch(async () => {
      const result = await collect(db, options);
      for (const line of [
        ...result.flowLabelFailures,
        ...result.ticketCloseFailures,
      ]) {
        console.error(line);
      }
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
  githubApp: GithubAppTokens,
): CollectLoop {
  const dispatch = startDispatch(db);
  return startCollection(
    db,
    env.FACTORYDECK_COLLECT_INTERVAL_MINUTES,
    { secretKey: secretKey(env.FACTORYDECK_SECRET_KEY), githubApp },
    () => void dispatch.trigger(),
  );
}

function startDeliveries(
  db: Database,
  key: SecretKey,
  publicUrl: string | undefined,
): DeliveryLoop {
  return startDeliveryLoop(
    deliveries({
      db,
      secretKey: () => key,
      sender: defaultSender(),
      publicUrl: () => publicUrl,
    }),
    (error) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Notification delivery failed: ${message}`);
    },
  );
}

function startBackgroundLoops(
  db: Database,
  env: Pick<
    Env,
    'FACTORYDECK_COLLECT_INTERVAL_MINUTES' | 'FACTORYDECK_SECRET_KEY'
  >,
  githubApp: GithubAppTokens,
  { publicUrl }: InstanceAddress,
): CollectLoop {
  startDeliveries(db, secretKey(env.FACTORYDECK_SECRET_KEY), publicUrl);
  return startCollectionAndDispatch(db, env, githubApp);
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
    apply: () =>
      applyMigrations(url, MIGRATIONS_DIR, ({ from, to }) => {
        console.log(`Migration ${from} was renamed ${to}; not applied again.`);
      }),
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
  const cliLatest = serverCliLatest(env);
  const { db } = createDatabase(env.DATABASE_URL);
  const checkDatabase = databaseCheck(db);
  const rules = () => withProjectRules(db, DEFAULT_CONFIG);
  const githubApp = githubAppTokens({
    secretKey: secretKey(env.FACTORYDECK_SECRET_KEY),
  });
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
    ...ruledSources(db, rules, {
      inactiveAfterMinutes: env.FACTORYDECK_INACTIVE_AFTER_MINUTES,
    }),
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
      yourMove: (project) => yourMoveCount(db, project),
    },
    runners: runnerList(db),
    cliLatestVersion: cliLatest.version,
    runnerTokens: runnerTokens(db),
    auth: { ...setup, ...signInSessions(db), signInLimit: signInLimit() },
    ...accountSources(db, env, githubApp),
  });
  for (const line of removedVariableLines(process.env)) console.error(line);
  await listenAndAnnounce(app, address, env.FACTORYDECK_PORT, cliLatest.stop);
  const applied = await migrateSchema(env.DATABASE_URL, checkDatabase);
  schemaReady = true;
  console.log(`Database schema up to date (${applied} migrations applied).`);
  loops.leases = startLeaseSweep(db, checkDatabase);
  await startSetup(setup);
  loops.collection = startBackgroundLoops(db, env, githubApp, address);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
