import type { NewConnection } from '../trackers/connection-fields.ts';
import {
  type TrackerRefusal,
  otherWorkspace,
} from '../trackers/connection-types.ts';
import type { StoredConnection } from '../trackers/connections.ts';
import type { Clock } from '../trackers/deadline.ts';
import {
  type JiraCheck,
  type JiraTransport,
  checkJiraCredentials,
} from '../trackers/jira.ts';
import {
  type LinearCheck,
  type LinearTransport,
  checkLinearKey,
} from '../trackers/linear.ts';

export interface CheckTransports {
  linear: LinearTransport;
  jira: JiraTransport;
  jiraClock?: Clock;
}

export interface CheckRefusal {
  status: 422 | 503;
  body: TrackerRefusal;
}

type CheckFailure =
  Exclude<LinearCheck, { status: 'ok' }> | Exclude<JiraCheck, { status: 'ok' }>;

function refusalOf(check: CheckFailure): CheckRefusal {
  return {
    status: check.status === 'refused' ? 422 : 503,
    body: {
      error: check.error,
      message: check.message,
      ...('field' in check && check.field !== undefined
        ? { field: check.field }
        : {}),
    },
  };
}

export type CheckedNew =
  { status: 'ok'; site: string; email: string | null } | CheckRefusal;

export async function checkNew(
  t: CheckTransports,
  connection: NewConnection,
): Promise<CheckedNew> {
  if (connection.kind === 'jira') {
    const { site, email, token, team } = connection;
    const check = await checkJiraCredentials(
      t.jira,
      { site, email, token },
      team,
      t.jiraClock,
    );
    return check.status === 'ok'
      ? { status: 'ok', site, email }
      : refusalOf(check);
  }
  const check = await checkLinearKey(
    t.linear,
    connection.token,
    connection.team,
  );
  return check.status === 'ok'
    ? { status: 'ok', site: check.urlKey, email: null }
    : refusalOf(check);
}

export interface StoredCredentials {
  email: string;
  token: string;
  team: string;
}

export async function checkStored(
  t: CheckTransports,
  found: StoredConnection,
  { email, token, team }: StoredCredentials,
): Promise<CheckRefusal | undefined> {
  if (found.kind === 'jira') {
    const check = await checkJiraCredentials(
      t.jira,
      { site: found.site, email, token },
      team,
      t.jiraClock,
    );
    return check.status === 'ok' ? undefined : refusalOf(check);
  }
  const check = await checkLinearKey(t.linear, token, team);
  if (check.status !== 'ok') return refusalOf(check);
  if (check.urlKey !== found.site) {
    return { status: 422, body: otherWorkspace(check.urlKey, found.site) };
  }
  return undefined;
}
