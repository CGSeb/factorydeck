import { existsSync } from 'node:fs';
import path from 'node:path';
import { FACTORY_FILE } from '../../src/ingest/factory.ts';
import type { Context } from './context.ts';
import { readCredentials } from './credentials.ts';
import {
  type DashboardSettings,
  dashboardsPath,
  readDashboards,
  updateDashboards,
} from './dashboards.ts';
import { credentialsPath, homeFile } from './home.ts';
import { gitRoot, sentRemote } from './push/projects.ts';
import { readState } from './push/state.ts';
import { runnerTokenSetup } from './runner-token.ts';
import { formatRows } from './status.ts';

export type DashboardAction =
  { name: 'list' } | { name: 'set'; origin: string } | { name: 'unset' };

const EXIT_OK = 0;
const EXIT_FAILURE = 1;

async function list(context: Context): Promise<number> {
  const settings = await readDashboards(dashboardsPath(context));
  const rows = Object.entries(settings).sort(([left], [right]) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
  if (rows.length === 0) {
    context.output.out('No dashboard set on this machine.');
    return EXIT_OK;
  }
  for (const line of formatRows(rows, context.output.terminal)) {
    context.output.out(line);
  }
  return EXIT_OK;
}

async function originRemote(
  context: Context,
  root: string,
): Promise<string | null> {
  return sentRemote(
    await context.exec('git', ['remote', 'get-url', 'origin'], root),
  );
}

function fail(context: Context, message: string): number {
  context.output.err(message);
  return EXIT_FAILURE;
}

function loggedIn(
  origin: string,
  servers: Record<string, unknown>,
  context: Context,
): boolean {
  if (servers[origin] !== undefined) return true;
  const setup = runnerTokenSetup(context.env, context.hostname);
  return setup.kind === 'token' && setup.origin === origin;
}

function without(
  settings: DashboardSettings,
  remotes: readonly string[],
): DashboardSettings {
  return Object.fromEntries(
    Object.entries(settings).filter(([remote]) => !remotes.includes(remote)),
  );
}

async function set(origin: string, context: Context): Promise<number> {
  const root = await gitRoot(context, context.cwd);
  if (root === undefined) return fail(context, 'Not in a git repository.');
  if (!existsSync(path.join(root, FACTORY_FILE))) {
    return fail(context, `No docs/agents/factory.yml in ${root}.`);
  }
  const remote = await originRemote(context, root);
  if (remote === null) return fail(context, `No origin remote in ${root}.`);
  const file = dashboardsPath(context);
  await readDashboards(file);
  const credentials = await readCredentials(credentialsPath(context));
  await updateDashboards(file, (settings) => ({
    ...without(settings, [remote]),
    [remote]: origin,
  }));
  context.output.out(`${remote}: sessions are now sent to ${origin}.`);
  if (!loggedIn(origin, credentials.servers, context)) {
    context.output.out(`Run factorydeck login ${origin}.`);
  }
  return EXIT_OK;
}

async function unset(context: Context): Promise<number> {
  const root = await gitRoot(context, context.cwd);
  if (root === undefined) return fail(context, 'Not in a git repository.');
  const current = await originRemote(context, root);
  const { projects } = await readState(homeFile(context, 'state.json'));
  const recorded = projects[root]?.remote ?? null;
  const remotes = [
    ...new Set([current, recorded].filter((item) => item !== null)),
  ];
  if (remotes.length === 0) {
    return fail(context, `No origin remote in ${root}.`);
  }
  const file = dashboardsPath(context);
  const settings = await readDashboards(file);
  const removed = remotes.filter((remote) => settings[remote] !== undefined);
  if (removed.length > 0) {
    await updateDashboards(file, (latest) => without(latest, removed));
  }
  for (const remote of remotes) {
    context.output.out(
      removed.includes(remote)
        ? `${remote}: the setting of this machine is removed.`
        : `${remote}: no setting on this machine.`,
    );
  }
  return EXIT_OK;
}

export function dashboard(
  action: DashboardAction,
  context: Context,
): Promise<number> {
  if (action.name === 'set') return set(action.origin, context);
  if (action.name === 'unset') return unset(context);
  return list(context);
}
