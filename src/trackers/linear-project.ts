import { isJson } from '../git-host/parse.ts';
import {
  LINEAR_TIMEOUT_MS,
  type LinearAnswer,
  type LinearCheck,
  type LinearTransport,
  UNREACHABLE,
  askLinear,
  refusalOf,
} from './linear.ts';

export const PROJECT_CHECK_QUERY = [
  'query FactoryDeckProjectCheck($team: String!, $project: ID, $withProject: Boolean!, $label: String, $withLabel: Boolean!, $states: [String!]!) {',
  '  viewer { id }',
  '  teams(filter: { key: { eq: $team } }, first: 1) {',
  '    nodes {',
  '      key',
  '      projects(filter: { id: { eq: $project } }) @include(if: $withProject) { nodes { id name } }',
  '      states(filter: { name: { in: $states } }, first: 250) { nodes { name } }',
  '    }',
  '  }',
  '  issueLabels(filter: { name: { eq: $label } }, first: 250) @include(if: $withLabel) { nodes { name team { key } } }',
  '}',
].join('\n');

export interface ProjectCheckRequest {
  team: string;
  project: string | null;
  label: string | null;
  states: string[];
}

export interface LinearTeam {
  project: { id: string; name: string } | null;
  label: boolean;
  states: string[];
}

export type LinearProjectRead =
  | { status: 'ok'; team: LinearTeam | null }
  | Exclude<LinearCheck, { status: 'ok' }>;

function nodesOf(connection: unknown): Record<string, unknown>[] | undefined {
  if (!isJson(connection) || !Array.isArray(connection['nodes'])) {
    return undefined;
  }
  return connection['nodes'].filter(isJson);
}

function stringsOf(nodes: Record<string, unknown>[], key: string): string[] {
  return nodes.flatMap((node) => {
    const value = node[key];
    return typeof value === 'string' ? [value] : [];
  });
}

function projectOf(
  team: Record<string, unknown>,
  id: string | null,
): { id: string; name: string } | null | undefined {
  if (id === null) return null;
  const nodes = nodesOf(team['projects']);
  if (nodes === undefined) return undefined;
  const found = nodes.find((node) => node['id'] === id);
  const name = found?.['name'];
  return typeof name === 'string' ? { id, name } : null;
}

function labelFound(
  data: Record<string, unknown>,
  { label, team }: ProjectCheckRequest,
): boolean | undefined {
  if (label === null) return true;
  const nodes = nodesOf(data['issueLabels']);
  if (nodes === undefined) return undefined;
  return nodes.some((node) => {
    if (node['name'] !== label) return false;
    const owner = node['team'];
    return owner === null || (isJson(owner) && owner['key'] === team);
  });
}

function teamOf(
  data: Record<string, unknown>,
  request: ProjectCheckRequest,
): LinearTeam | null | undefined {
  const teams = nodesOf(data['teams']);
  if (teams === undefined) return undefined;
  const team = teams.find((node) => node['key'] === request.team);
  if (team === undefined) return null;
  const project = projectOf(team, request.project);
  const label = labelFound(data, request);
  const states = nodesOf(team['states']);
  if (project === undefined || label === undefined || states === undefined) {
    return undefined;
  }
  return { project, label, states: stringsOf(states, 'name') };
}

export function linearProjectOf(
  answer: LinearAnswer,
  request: ProjectCheckRequest,
): LinearProjectRead {
  const refusal = refusalOf(answer);
  if (refusal !== undefined) return refusal;
  if (answer.status !== 200 || !isJson(answer.body)) return UNREACHABLE;
  const data = answer.body['data'];
  if (!isJson(data) || !isJson(data['viewer'])) return UNREACHABLE;
  const team = teamOf(data, request);
  return team === undefined ? UNREACHABLE : { status: 'ok', team };
}

export async function readLinearProject(
  transport: LinearTransport,
  key: string,
  request: ProjectCheckRequest,
  timeoutMs: number = LINEAR_TIMEOUT_MS,
): Promise<LinearProjectRead> {
  const answer = await askLinear(
    transport,
    {
      key,
      query: PROJECT_CHECK_QUERY,
      variables: {
        team: request.team,
        project: request.project,
        withProject: request.project !== null,
        label: request.label,
        withLabel: request.label !== null,
        states: request.states,
      },
    },
    timeoutMs,
  );
  return answer === undefined ? UNREACHABLE : linearProjectOf(answer, request);
}
