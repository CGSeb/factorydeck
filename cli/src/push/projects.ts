import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'yaml';
import { FACTORY_FILE } from '../../../src/ingest/factory.ts';
import { resolveProjects } from '../../../src/ingest/project.ts';
import { parseRemote } from '../../../src/team/remote.ts';
import type { Context } from '../context.ts';
import { serverOrigin } from '../origin.ts';
import type { PushSession } from './logs.ts';
import type { ProjectEntry, PushState } from './state.ts';

export type DashboardUrl =
  { status: 'none' } | { status: 'invalid' } | { status: 'ok'; origin: string };

export interface Destinations {
  bySession: Map<string, ProjectEntry>;
  invalidRoots: string[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

async function gitRoot(
  context: Context,
  cwd: string,
): Promise<string | undefined> {
  const out = await context.exec(
    'git',
    ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    cwd,
  );
  const commonDir = (out ?? '').trim();
  return commonDir === '' ? undefined : path.dirname(commonDir);
}

async function destinationOf(
  root: string,
  state: PushState,
  context: Context,
  invalid: string[],
): Promise<ProjectEntry | undefined> {
  if (!existsSync(root)) return state.projects[root];
  const text = await readFile(path.join(root, FACTORY_FILE), 'utf8').catch(
    () => undefined,
  );
  const url =
    text === undefined ? { status: 'none' as const } : dashboardUrl(text);
  if (url.status !== 'ok') {
    if (url.status === 'invalid') invalid.push(root);
    delete state.projects[root];
    return undefined;
  }
  const remote = sentRemote(
    await context.exec('git', ['remote', 'get-url', 'origin'], root),
  );
  const entry = { dashboardOrigin: url.origin, remote };
  state.projects[root] = entry;
  return entry;
}

export async function resolveDestinations(
  sessions: readonly PushSession[],
  state: PushState,
  context: Context,
): Promise<Destinations> {
  const cwds = sessions.flatMap(({ cwd }) => (cwd === null ? [] : [cwd]));
  const roots = await resolveProjects(
    cwds,
    Object.keys(state.projects),
    (cwd) => gitRoot(context, cwd),
  );
  const byRoot = new Map<string, ProjectEntry | undefined>();
  const invalidRoots: string[] = [];
  for (const root of [...new Set(roots.values())].sort()) {
    byRoot.set(root, await destinationOf(root, state, context, invalidRoots));
  }
  const bySession = new Map<string, ProjectEntry>();
  for (const session of sessions) {
    const root = session.cwd === null ? undefined : roots.get(session.cwd);
    const entry = root === undefined ? undefined : byRoot.get(root);
    if (entry !== undefined) bySession.set(session.key, entry);
  }
  return { bySession, invalidRoots };
}
