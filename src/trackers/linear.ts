import { isJson, jsonOf } from '../git-host/parse.ts';
import { type Clock, realClock, withDeadline } from './deadline.ts';

export const LINEAR_URL = 'https://api.linear.app/graphql';
export const LINEAR_TIMEOUT_MS = 10_000;

export interface LinearRequest {
  key: string;
  query: string;
  variables: Record<string, unknown>;
  signal: AbortSignal;
}

export interface LinearAnswer {
  status: number;
  headers: Record<string, string>;
  body: unknown;
}

export type LinearTransport = (request: LinearRequest) => Promise<LinearAnswer>;

export function fetchLinear(url: string = LINEAR_URL): LinearTransport {
  return async ({ key, query, variables, signal }) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { authorization: key, 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal,
    });
    return {
      status: response.status,
      headers: Object.fromEntries(response.headers.entries()),
      body: jsonOf(await response.text()),
    };
  };
}

export const CHECK_QUERY = [
  'query FactoryDeckCheck($team: String!) {',
  '  viewer { id }',
  '  organization { urlKey }',
  '  teams(filter: { key: { eq: $team } }, first: 1) { nodes { key } }',
  '}',
].join('\n');

export type LinearRefusal = 'BAD_TOKEN' | 'NO_TEAM' | 'RATE_LIMITED';

export type LinearCheck =
  | { status: 'ok'; urlKey: string }
  | { status: 'refused'; error: LinearRefusal; message: string }
  | { status: 'unreachable'; error: 'TRACKER_UNREACHABLE'; message: string };

export const BAD_LINEAR_KEY = 'Linear refused this API key.';
export const LINEAR_RATE_LIMITED =
  "Linear's rate limit is reached; try again in a few minutes.";
export const LINEAR_UNREACHABLE = 'Linear did not answer.';

export function noLinearTeam(team: string): string {
  return `Linear has no team ${team} that this key can read.`;
}

export function errorCodes(body: unknown): string[] {
  if (!isJson(body) || !Array.isArray(body['errors'])) return [];
  return body['errors'].flatMap((error: unknown) => {
    if (!isJson(error) || !isJson(error['extensions'])) return [];
    const code = error['extensions']['code'];
    return typeof code === 'string' ? [code] : [];
  });
}

function teamKeys(teams: unknown): string[] | undefined {
  if (!isJson(teams) || !Array.isArray(teams['nodes'])) return undefined;
  return teams['nodes'].flatMap((node: unknown) =>
    isJson(node) && typeof node['key'] === 'string' ? [node['key']] : [],
  );
}

export const UNREACHABLE: Exclude<LinearCheck, { status: 'ok' }> = {
  status: 'unreachable',
  error: 'TRACKER_UNREACHABLE',
  message: LINEAR_UNREACHABLE,
};

export function refusalOf(
  answer: LinearAnswer,
): Exclude<LinearCheck, { status: 'ok' }> | undefined {
  const codes = errorCodes(answer.body);
  if (answer.status === 401 || codes.includes('AUTHENTICATION_ERROR')) {
    return { status: 'refused', error: 'BAD_TOKEN', message: BAD_LINEAR_KEY };
  }
  if (answer.status === 429 || codes.includes('RATELIMITED')) {
    return {
      status: 'refused',
      error: 'RATE_LIMITED',
      message: LINEAR_RATE_LIMITED,
    };
  }
  return undefined;
}

function workspaceOf(
  answer: LinearAnswer,
): { urlKey: string; teams: string[] } | undefined {
  if (answer.status !== 200 || !isJson(answer.body)) return undefined;
  const data = answer.body['data'];
  if (!isJson(data) || !isJson(data['viewer'])) return undefined;
  const organization = data['organization'];
  const urlKey = isJson(organization) ? organization['urlKey'] : undefined;
  const teams = teamKeys(data['teams']);
  if (typeof urlKey !== 'string' || urlKey === '' || teams === undefined) {
    return undefined;
  }
  return { urlKey, teams };
}

export function linearCheckOf(answer: LinearAnswer, team: string): LinearCheck {
  const refusal = refusalOf(answer);
  if (refusal !== undefined) return refusal;
  const workspace = workspaceOf(answer);
  if (workspace === undefined) return UNREACHABLE;
  if (!workspace.teams.includes(team)) {
    return { status: 'refused', error: 'NO_TEAM', message: noLinearTeam(team) };
  }
  return { status: 'ok', urlKey: workspace.urlKey };
}

export async function askLinear(
  transport: LinearTransport,
  request: Omit<LinearRequest, 'signal'>,
  timeoutMs: number = LINEAR_TIMEOUT_MS,
  clock: Clock = realClock,
): Promise<LinearAnswer | undefined> {
  return withDeadline(
    (signal) => transport({ ...request, signal }),
    timeoutMs,
    clock,
  );
}

export async function checkLinearKey(
  transport: LinearTransport,
  key: string,
  team: string,
  timeoutMs: number = LINEAR_TIMEOUT_MS,
): Promise<LinearCheck> {
  const answer = await askLinear(
    transport,
    { key, query: CHECK_QUERY, variables: { team } },
    timeoutMs,
  );
  return answer === undefined ? UNREACHABLE : linearCheckOf(answer, team);
}
