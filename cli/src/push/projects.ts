import { compareText } from '../../../src/text/compare.ts';
import { isObject } from '../json.ts';
import { existsSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'yaml';
import { mapConcurrent } from '../../../src/ingest/concurrent.ts';
import { FACTORY_FILE } from '../../../src/ingest/factory.ts';
import { resolveProjects } from '../../../src/ingest/project.ts';
import { parseRemote } from '../../../src/team/remote.ts';
import type { Context } from '../context.ts';
import type { DashboardSettings } from '../dashboards.ts';
import { cliHome } from '../home.ts';
import { serverOrigin } from '../origin.ts';
import { instanceFolder } from '../runner/workspace.ts';
import { plainRepositoryRoot } from './git-root.ts';
import type { PushSession } from './logs.ts';
import type { ProjectEntry, PushState } from './state.ts';

export type DashboardUrl =
  { status: 'none' } | { status: 'invalid' } | { status: 'ok'; origin: string };

export interface Destination {
  dashboardOrigin: string;
  remote: string | null;
}

export interface ChangedRoot {
  root: string;
  from: string;
  to: string | null;
}

export interface Destinations {
  bySession: Map<string, Destination>;
  invalidRoots: string[];
  changedRoots: ChangedRoot[];
}

interface Lookup {
  state: PushState;
  context: Context;
  settings: DashboardSettings;
  invalidRoots: string[];
  changedRoots: ChangedRoot[];
}

function parsedYaml(text: string): { value: unknown } | undefined {
  try {
    return { value: parse(text, { logLevel: 'error' }) as unknown };
  } catch {
    return undefined;
  }
}

export function dashboardUrl(text: string): DashboardUrl {
  const parsed = parsedYaml(text);
  if (parsed === undefined) return { status: 'invalid' };
  const dashboard = isObject(parsed.value)
    ? parsed.value['dashboard']
    : undefined;
  const url = isObject(dashboard) ? dashboard['url'] : undefined;
  if (url === undefined || url === null) return { status: 'none' };
  if (typeof url !== 'string') return { status: 'invalid' };
  if (url.trim() === '') return { status: 'none' };
  const origin = serverOrigin(url);
  return origin === undefined
    ? { status: 'invalid' }
    : { status: 'ok', origin };
}

export function sentRemote(raw: string | undefined): string | null {
  const parsed = raw === undefined ? undefined : parseRemote(raw);
  return parsed === undefined ? null : parsed.remote;
}

export async function gitRoot(
  context: Context,
  cwd: string,
): Promise<string | undefined> {
  const plain = await plainRepositoryRoot(cwd, context.env);
  if (plain !== undefined) return plain;
  const out = await context.exec(
    'git',
    ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    cwd,
  );
  const commonDir = (out ?? '').trim();
  return commonDir === '' ? undefined : path.dirname(commonDir);
}

const GIT_LOOKUPS = 8;

const SLOT_FOLDER = /^slot-([2-9]|1[0-6])$/;

interface RunnerClone {
  origin: string | undefined;
  repo: string;
}

function realFolder(folder: string): string {
  try {
    return realpathSync(folder);
  } catch {
    return folder;
  }
}

function runnerCloneOf(
  root: string,
  home: string,
  loggedIn: readonly string[],
): RunnerClone | undefined {
  for (const runner of new Set([
    path.join(home, 'runner'),
    path.join(realFolder(home), 'runner'),
  ])) {
    const [folder, slug, inner] = path.relative(runner, root).split(path.sep);
    if (
      folder === undefined ||
      slug === undefined ||
      folder === '' ||
      slug === '' ||
      folder === '..' ||
      path.isAbsolute(folder)
    ) {
      continue;
    }
    const origins = loggedIn.filter(
      (origin) => instanceFolder(origin) === folder,
    );
    return {
      origin: origins.length === 1 ? origins[0] : undefined,
      repo: path.join(
        runner,
        folder,
        slug,
        ...(inner !== undefined && SLOT_FOLDER.test(inner) ? [inner] : []),
        'repo',
      ),
    };
  }
  return undefined;
}

async function runnerDestination(
  root: string,
  clone: RunnerClone,
  state: PushState,
  context: Context,
): Promise<Destination | undefined> {
  const known = state.projects[root];
  if (
    clone.origin === undefined ||
    (existsSync(clone.repo) && !existsSync(path.join(clone.repo, FACTORY_FILE)))
  ) {
    delete state.projects[root];
    return undefined;
  }
  if (!existsSync(clone.repo)) {
    return known === undefined
      ? undefined
      : { dashboardOrigin: clone.origin, remote: known.remote };
  }
  const remote = sentRemote(
    await context.exec('git', ['remote', 'get-url', 'origin'], clone.repo),
  );
  const entry = { dashboardOrigin: clone.origin, remote };
  state.projects[root] = entry;
  return entry;
}

function settingOf(
  settings: DashboardSettings,
  remote: string | null,
): string | undefined {
  return remote === null || !Object.hasOwn(settings, remote)
    ? undefined
    : settings[remote];
}

function goneDestination(
  known: ProjectEntry | undefined,
  settings: DashboardSettings,
): Destination | undefined {
  if (known === undefined) return undefined;
  const origin = settingOf(settings, known.remote) ?? known.dashboardOrigin;
  return origin === null
    ? undefined
    : { dashboardOrigin: origin, remote: known.remote };
}

function remoteChanged(
  known: ProjectEntry | undefined,
  remote: string | null,
  settings: DashboardSettings,
): known is ProjectEntry & { remote: string } {
  return (
    known !== undefined &&
    known.remote !== null &&
    known.remote !== remote &&
    settingOf(settings, known.remote) !== undefined &&
    settingOf(settings, remote) === undefined
  );
}

async function destinationOf(
  root: string,
  lookup: Lookup,
): Promise<Destination | undefined> {
  const { state, context, settings } = lookup;
  const known = state.projects[root];
  if (!existsSync(root)) return goneDestination(known, settings);
  const text = await readFile(path.join(root, FACTORY_FILE), 'utf8').catch(
    () => undefined,
  );
  if (text === undefined) {
    delete state.projects[root];
    return undefined;
  }
  const remote = sentRemote(
    await context.exec('git', ['remote', 'get-url', 'origin'], root),
  );
  if (remoteChanged(known, remote, settings)) {
    lookup.changedRoots.push({ root, from: known.remote, to: remote });
    return undefined;
  }
  return factoryDestination(root, { url: dashboardUrl(text), remote }, lookup);
}

function factoryDestination(
  root: string,
  { url, remote }: { url: DashboardUrl; remote: string | null },
  { state, settings, invalidRoots }: Lookup,
): Destination | undefined {
  const setting = settingOf(settings, remote);
  if (setting !== undefined) {
    const dashboardOrigin = url.status === 'ok' ? url.origin : null;
    state.projects[root] = { dashboardOrigin, remote };
    return { dashboardOrigin: setting, remote };
  }
  if (url.status !== 'ok') {
    if (url.status === 'invalid') invalidRoots.push(root);
    delete state.projects[root];
    return undefined;
  }
  const entry = { dashboardOrigin: url.origin, remote };
  state.projects[root] = entry;
  return entry;
}

export interface MachineSetup {
  loggedIn: readonly string[];
  settings: DashboardSettings;
}

export async function resolveDestinations(
  sessions: readonly PushSession[],
  state: PushState,
  context: Context,
  { loggedIn, settings }: MachineSetup,
): Promise<Destinations> {
  const cwds = sessions.flatMap(({ cwd }) => (cwd === null ? [] : [cwd]));
  const roots = await resolveProjects(
    cwds,
    Object.keys(state.projects),
    (cwd) => gitRoot(context, cwd),
  );
  const byRoot = new Map<string, Destination | undefined>();
  const lookup: Lookup = {
    state,
    context,
    settings,
    invalidRoots: [],
    changedRoots: [],
  };
  const home = cliHome(context);
  const sortedRoots = [...new Set(roots.values())].sort(compareText);
  const destinations = await mapConcurrent(sortedRoots, GIT_LOOKUPS, (root) => {
    const clone = runnerCloneOf(root, home, loggedIn);
    return clone === undefined
      ? destinationOf(root, lookup)
      : runnerDestination(root, clone, state, context);
  });
  for (const [index, root] of sortedRoots.entries()) {
    byRoot.set(root, destinations[index]);
  }
  lookup.invalidRoots.sort(compareText);
  lookup.changedRoots.sort((a, b) => (a.root < b.root ? -1 : 1));
  const bySession = new Map<string, Destination>();
  for (const session of sessions) {
    const root = session.cwd === null ? undefined : roots.get(session.cwd);
    const entry = root === undefined ? undefined : byRoot.get(root);
    if (entry !== undefined) bySession.set(session.key, entry);
  }
  return {
    bySession,
    invalidRoots: lookup.invalidRoots,
    changedRoots: lookup.changedRoots,
  };
}
