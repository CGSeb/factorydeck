import { TOKEN_UNREADABLE } from '../team/effective-token.ts';
import { NO_SECRET_KEY } from '../team/git-host-kind.ts';
import { type SecretKey, decryptSecret } from '../team/token-cipher.ts';
import type { Clock } from '../trackers/deadline.ts';
import {
  JIRA_UNREACHABLE,
  type JiraCredentials,
  type JiraTransport,
  jiraProjectPath,
  jiraStatusesOf,
  noJiraProject,
} from '../trackers/jira.ts';
import {
  JIRA_TOKEN_UNREADABLE,
  type JiraClient,
  JiraReadFailure,
  jiraClient,
  jiraRenamed,
} from '../trackers/jira-client.ts';
import {
  type JiraFilters,
  type JiraIssueReader,
  jiraIssueReader,
} from '../trackers/jira-issues.ts';
import { wantedStates } from '../trackers/project-check.ts';
import {
  FACTORY_NOT_JIRA,
  JIRA_PROJECT_MISMATCH,
  labelMismatch,
  missingStates,
  teamMismatch,
} from '../trackers/project-tracker-types.ts';
import type { TrackerProject } from './collect-linear.ts';
import { mappedStatuses } from './collect-linear.ts';
import type { ProjectOutcomeSettings } from './outcome-settings.ts';
import { field } from './parse.ts';

export interface JiraReadOptions {
  secretKey: SecretKey;
  transport: JiraTransport;
  settings: ProjectOutcomeSettings;
  startedAt: Date;
  clock?: Clock;
}

export function isJiraProject(tracker: TrackerProject | undefined): boolean {
  return tracker?.tracker.connection.kind === 'jira';
}

export function effectiveJiraKey({ tracker }: TrackerProject): string {
  return (tracker.team ?? tracker.connection.defaultScope).toUpperCase();
}

function tokenOf(secretKey: SecretKey, { tracker }: TrackerProject) {
  if (secretKey.status !== 'ok') return undefined;
  return decryptSecret(
    secretKey.key,
    { kind: 'connection', connectionId: tracker.connection.id },
    tracker.connection.tokenCiphertext,
  );
}

export type OpenedJiraCredentials =
  { ok: true; credentials: JiraCredentials } | { ok: false; error: string };

export function openJiraCredentials(
  secretKey: SecretKey,
  jira: TrackerProject,
): OpenedJiraCredentials {
  if (secretKey.status !== 'ok') return { ok: false, error: NO_SECRET_KEY };
  const token = tokenOf(secretKey, jira);
  if (token === undefined) return { ok: false, error: TOKEN_UNREADABLE };
  const { connection } = jira.tracker;
  return {
    ok: true,
    credentials: {
      site: connection.site,
      email: connection.email ?? '',
      token,
    },
  };
}

function factoryDrift(
  jira: TrackerProject,
  settings: ProjectOutcomeSettings,
): string | undefined {
  const factory = settings.tracker;
  const key = effectiveJiraKey(jira);
  const { label } = jira.tracker;
  if (factory.kind !== 'jira') return FACTORY_NOT_JIRA.message;
  if (factory.team !== null && factory.team.toUpperCase() !== key) {
    return teamMismatch(factory.team, key).message;
  }
  if (factory.label !== null && factory.label !== label) {
    return labelMismatch(factory.label, label).message;
  }
  if (factory.project !== null) return JIRA_PROJECT_MISMATCH.message;
  return undefined;
}

async function checkProject(client: JiraClient, key: string): Promise<void> {
  const project = await client.read({
    method: 'GET',
    path: jiraProjectPath(key),
    notFound: noJiraProject(key),
  });
  const found = field(project, 'key');
  if (typeof found !== 'string' || found === '') {
    throw new JiraReadFailure(JIRA_UNREACHABLE);
  }
  if (found !== key) throw new JiraReadFailure(jiraRenamed(key, found));
}

interface ProjectStatuses {
  categories: Map<string, string>;
  byId: Map<string, string>;
  names: Set<string>;
}

function statusesOf(types: unknown): ProjectStatuses {
  const statuses = jiraStatusesOf(types);
  if (statuses === undefined) throw new JiraReadFailure(JIRA_UNREACHABLE);
  return {
    categories: new Map(statuses.map(({ id, type }) => [id, type ?? ''])),
    byId: new Map(statuses.map(({ id, name }) => [id, name])),
    names: new Set(statuses.map(({ name }) => name)),
  };
}

async function readStatuses(
  client: JiraClient,
  key: string,
  settings: ProjectOutcomeSettings,
): Promise<Pick<ProjectStatuses, 'categories' | 'byId'>> {
  const { categories, byId, names } = statusesOf(
    await client.read({
      method: 'GET',
      path: `${jiraProjectPath(key)}/statuses`,
      notFound: noJiraProject(key),
    }),
  );
  const missing = wantedStates({
    ...settings.tracker,
    states: settings.labels,
  }).filter(({ name }) => !names.has(name));
  if (missing.length > 0) {
    throw new JiraReadFailure(
      missingStates(key, missing, 'Jira project').message,
    );
  }
  return { categories, byId };
}

export async function jiraIssues(
  jira: TrackerProject,
  { secretKey, transport, settings, startedAt, clock }: JiraReadOptions,
): Promise<JiraIssueReader> {
  const opened = openJiraCredentials(secretKey, jira);
  if (!opened.ok) throw new JiraReadFailure(JIRA_TOKEN_UNREADABLE);
  const drift = factoryDrift(jira, settings);
  if (drift !== undefined) throw new JiraReadFailure(drift);
  const { credentials } = opened;
  const client = jiraClient({
    transport,
    credentials,
    ...(clock === undefined ? {} : { clock }),
  });
  const filters: JiraFilters = {
    key: effectiveJiraKey(jira),
    label: jira.tracker.label,
  };
  await checkProject(client, filters.key);
  const { categories, byId } = await readStatuses(
    client,
    filters.key,
    settings,
  );
  return jiraIssueReader({
    client,
    filters,
    startedAt,
    site: credentials.site,
    mapped: mappedStatuses(settings.labels),
    categories,
    names: byId,
  });
}
