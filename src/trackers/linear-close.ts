import { field, list, text } from '../git-host/parse.ts';
import {
  LINEAR_NO_ANSWER,
  LINEAR_READ_TIMEOUT_MS,
  LinearFailure,
  dataOf,
  linearTeamGone,
} from './linear-client.ts';
import { ISSUE_STATE_MUTATION, linearNoStatus } from './linear-issue-host.ts';
import { keyNumbers } from './linear-pages.ts';
import {
  type LinearTransport,
  askLinear,
  errorCodes,
  refusalOf,
} from './linear.ts';

export const MAX_CLOSED_TICKETS = 20;

const CLOSED_TYPES: ReadonlySet<string> = new Set([
  'completed',
  'canceled',
  'duplicate',
]);

export const CLOSE_STATES_QUERY = [
  'query FactoryDeckCloseStates($team: String!) {',
  '  teams(filter: { key: { eq: $team } }, first: 1) {',
  '    nodes { key states(first: 250) { nodes { id name type position } } }',
  '  }',
  '}',
].join('\n');

export const CLOSE_TICKETS_QUERY = [
  'query FactoryDeckCloseTickets($filter: IssueFilter!, $first: Int!) {',
  '  issues(filter: $filter, first: $first) {',
  '    nodes { id identifier state { id name type } }',
  '  }',
  '}',
].join('\n');

export function noCompletedStatus(team: string): string {
  return `Linear team ${team} has no completed status.`;
}

export const LINEAR_MOVE_REFUSED = 'Linear refused the request: not saved.';

export class CloseFailure extends LinearFailure {
  readonly stops: boolean;

  constructor(message: string, stops: boolean) {
    super(message);
    this.stops = stops;
  }
}

export interface LinearState {
  id: string;
  name: string;
  type: string;
  position: number;
}

export interface LiveTicket {
  id: string;
  ref: string;
  state: { id: string; name: string; type: string };
}

export type CloseAsk = (
  query: string,
  variables: Record<string, unknown>,
) => Promise<Record<string, unknown>>;

export function closeAsk(
  transport: LinearTransport,
  key: string,
  timeoutMs: number = LINEAR_READ_TIMEOUT_MS,
): CloseAsk {
  return async (query, variables) => {
    const answer = await askLinear(
      transport,
      { key, query, variables },
      timeoutMs,
    );
    if (answer === undefined) throw new CloseFailure(LINEAR_NO_ANSWER, true);
    const stops =
      refusalOf(answer) !== undefined ||
      errorCodes(answer.body).includes('FORBIDDEN');
    try {
      return dataOf(answer);
    } catch (error) {
      if (error instanceof LinearFailure) {
        throw new CloseFailure(error.message, stops);
      }
      throw error;
    }
  };
}

function stateOf(node: Record<string, unknown>): LinearState | undefined {
  const id = text(node['id']);
  const name = text(node['name']);
  if (id === '' || name === '') return undefined;
  const position = node['position'];
  return {
    id,
    name,
    type: text(node['type']),
    position: typeof position === 'number' ? position : 0,
  };
}

export async function teamStates(
  ask: CloseAsk,
  team: string,
): Promise<LinearState[]> {
  const data = await ask(CLOSE_STATES_QUERY, { team });
  const [found] = list(field(data['teams'], 'nodes'));
  if (found === undefined) {
    throw new CloseFailure(linearTeamGone(team), false);
  }
  return list(field(found['states'], 'nodes')).flatMap(
    (node) => stateOf(node) ?? [],
  );
}

export function targetState(
  states: readonly LinearState[],
  team: string,
  done: string | null,
): LinearState | { missing: string } {
  if (done !== null) {
    return (
      states.find(({ name }) => name === done) ?? {
        missing: linearNoStatus(team, done),
      }
    );
  }
  const [first] = states
    .filter(({ type }) => type === 'completed')
    .sort((a, b) => a.position - b.position);
  return first ?? { missing: noCompletedStatus(team) };
}

function liveTicketOf(node: Record<string, unknown>): LiveTicket | undefined {
  const id = text(node['id']);
  const ref = text(node['identifier']);
  const state = node['state'];
  if (id === '' || ref === '' || typeof state !== 'object' || state === null) {
    return undefined;
  }
  return {
    id,
    ref,
    state: {
      id: text(field(state, 'id')),
      name: text(field(state, 'name')),
      type: text(field(state, 'type')),
    },
  };
}

export async function liveTickets(
  ask: CloseAsk,
  team: string,
  refs: readonly string[],
): Promise<Map<string, LiveTicket>> {
  const numbers = keyNumbers(refs, team);
  const data = await ask(CLOSE_TICKETS_QUERY, {
    filter: { team: { key: { eq: team } }, number: { in: numbers } },
    first: Math.max(numbers.length, 1),
  });
  const found = list(field(data['issues'], 'nodes')).flatMap(
    (node) => liveTicketOf(node) ?? [],
  );
  return new Map(found.map((ticket) => [ticket.ref, ticket]));
}

export function alreadyClosed(
  ticket: LiveTicket,
  target: LinearState | { missing: string },
): boolean {
  return (
    CLOSED_TYPES.has(ticket.state.type) ||
    ('id' in target && ticket.state.id === target.id)
  );
}

export async function moveTicket(
  ask: CloseAsk,
  ticket: LiveTicket,
  target: LinearState,
): Promise<void> {
  const data = await ask(ISSUE_STATE_MUTATION, {
    id: ticket.id,
    state: target.id,
  });
  if (field(data['issueUpdate'], 'success') !== true) {
    throw new CloseFailure(LINEAR_MOVE_REFUSED, false);
  }
}
