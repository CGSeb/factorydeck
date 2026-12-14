import type { Database } from '../db/client.ts';
import { TOKEN_UNREADABLE } from '../team/effective-token.ts';
import { NO_SECRET_KEY } from '../team/git-host-kind.ts';
import { type SecretKey, decryptSecret } from '../team/token-cipher.ts';
import {
  LINEAR_KEY_UNREADABLE,
  type LinearClient,
  LinearFailure,
  linearClient,
  linearTeamGone,
} from '../trackers/linear-client.ts';
import { linearIssueReader } from '../trackers/linear-issues.ts';
import { TEAM_STATES_QUERY } from '../trackers/linear-options.ts';
import type { LinearTransport } from '../trackers/linear.ts';
import { wantedStates } from '../trackers/project-check.ts';
import {
  type StoredProjectTracker,
  findTracker,
} from '../trackers/project-tracker-read.ts';
import {
  FACTORY_NOT_LINEAR,
  FLOW_STATES,
  labelMismatch,
  missingStates,
  projectMismatch,
  teamMismatch,
} from '../trackers/project-tracker-types.ts';
import { field, list, text } from './parse.ts';
import type { IssueReader } from './parse.ts';
import type { ProjectOutcomeSettings } from './outcome-settings.ts';
import type { StageLabels } from './outcome.ts';

export interface TrackerProject {
  projectId: number;
  tracker: StoredProjectTracker & {
    connection: NonNullable<StoredProjectTracker['connection']>;
  };
}

export async function trackerProjectOf(
  db: Pick<Database, 'select'>,
  projectId: number,
): Promise<TrackerProject | undefined> {
  const tracker = await findTracker(db, projectId);
  if (tracker?.connection == null) return undefined;
  return { projectId, tracker: { ...tracker, connection: tracker.connection } };
}

export const NOT_A_LINEAR_CONNECTION =
  "This project's tracker is not a Linear connection, and FactoryDeck does not read its tickets yet.";

function keyOf(secretKey: SecretKey, { projectId, tracker }: TrackerProject) {
  if (secretKey.status !== 'ok') return undefined;
  if (tracker.connection.kind !== 'linear') return undefined;
  return tracker.ownToken === null
    ? decryptSecret(
        secretKey.key,
        { kind: 'connection', connectionId: tracker.connection.id },
        tracker.connection.tokenCiphertext,
      )
    : decryptSecret(
        secretKey.key,
        { kind: 'project-tracker', projectId: projectId },
        tracker.ownToken.ciphertext,
      );
}

export type OpenedLinearKey =
  { ok: true; key: string } | { ok: false; error: string };

export function openLinearKey(
  secretKey: SecretKey,
  linear: TrackerProject,
): OpenedLinearKey {
  if (secretKey.status !== 'ok') return { ok: false, error: NO_SECRET_KEY };
  if (linear.tracker.connection.kind !== 'linear') {
    return { ok: false, error: NOT_A_LINEAR_CONNECTION };
  }
  const key = keyOf(secretKey, linear);
  return key === undefined
    ? { ok: false, error: TOKEN_UNREADABLE }
    : { ok: true, key };
}

export function effectiveTeamOf({ tracker }: TrackerProject): string {
  return tracker.team ?? tracker.connection.defaultScope;
}

function factoryDrift(
  linear: TrackerProject,
  settings: ProjectOutcomeSettings,
): string | undefined {
  const factory = settings.tracker;
  const team = effectiveTeamOf(linear);
  const project = linear.tracker.project?.name ?? null;
  const { label } = linear.tracker;
  if (factory.kind !== 'linear') return FACTORY_NOT_LINEAR.message;
  if (
    factory.team !== null &&
    factory.team.toUpperCase() !== team.toUpperCase()
  ) {
    return teamMismatch(factory.team, team).message;
  }
  if (factory.project !== null && factory.project !== project) {
    return projectMismatch(factory.project, project).message;
  }
  if (factory.label !== null && factory.label !== label) {
    return labelMismatch(factory.label, label).message;
  }
  return undefined;
}

async function checkStates(
  client: LinearClient,
  team: string,
  settings: ProjectOutcomeSettings,
): Promise<void> {
  const data = await client.ask(TEAM_STATES_QUERY, { team, first: 250 });
  const [found] = list(field(data['teams'], 'nodes'));
  if (found === undefined) throw new LinearFailure(linearTeamGone(team));
  const names = new Set(
    list(field(found['states'], 'nodes')).map((state) => text(state['name'])),
  );
  const missing = wantedStates({
    ...settings.tracker,
    states: settings.labels,
  }).filter(({ name }) => !names.has(name));
  if (missing.length > 0) {
    throw new LinearFailure(missingStates(team, missing).message);
  }
}

export function mappedStatuses(labels: StageLabels): Set<string> {
  return new Set(FLOW_STATES.map((key) => labels[key]));
}

export async function linearIssues(
  linear: TrackerProject,
  {
    secretKey,
    transport,
    settings,
  }: {
    secretKey: SecretKey;
    transport: LinearTransport;
    settings: ProjectOutcomeSettings;
  },
): Promise<IssueReader> {
  if (linear.tracker.connection.kind !== 'linear') {
    throw new LinearFailure(NOT_A_LINEAR_CONNECTION);
  }
  const key = keyOf(secretKey, linear);
  if (key === undefined) throw new LinearFailure(LINEAR_KEY_UNREADABLE);
  const drift = factoryDrift(linear, settings);
  if (drift !== undefined) throw new LinearFailure(drift);
  const team = effectiveTeamOf(linear);
  const client = linearClient({ transport, key });
  await checkStates(client, team, settings);
  return linearIssueReader({
    client,
    filters: {
      team,
      project: linear.tracker.project?.id ?? null,
      label: linear.tracker.label,
    },
    mapped: mappedStatuses(settings.labels),
  });
}
