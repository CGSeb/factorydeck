import { isJson } from '../git-host/parse.ts';
import { withoutTrailing } from '../text/trailing.ts';
import {
  LINEAR_UNREACHABLE,
  type LinearAnswer,
  type LinearTransport,
  askLinear,
  refusalOf,
} from './linear.ts';

export const LINEAR_READ_TIMEOUT_MS = 30_000;
export const LINEAR_REQUEST_LIMIT = 400;
export const LINEAR_PAGE_SIZE = 50;

export const LINEAR_KEY_REFUSED = "Linear refused the project's API key.";
export const LINEAR_RATE_LIMIT_REACHED =
  "Linear's rate limit is reached; the next collection will try again.";
export const LINEAR_KEY_UNREADABLE =
  'The Linear API key cannot be decrypted: set it again.';
export const LINEAR_TOO_MANY_REQUESTS = `Linear has more tickets than one collection reads (${String(LINEAR_REQUEST_LIMIT)} requests); add a Linear project or label filter.`;

export function linearTeamGone(team: string): string {
  return `The Linear team ${team} no longer exists.`;
}

export function linearRefusedRequest(message: string): string {
  return `Linear refused the request: ${withoutTrailing(message, '.')}.`;
}

export class LinearFailure extends Error {}

export interface LinearClient {
  ask: (
    query: string,
    variables: Record<string, unknown>,
  ) => Promise<Record<string, unknown>>;
}

export interface LinearClientOptions {
  transport: LinearTransport;
  key: string;
  timeoutMs?: number;
  limit?: number;
}

function firstErrorMessage(body: unknown): string | undefined {
  if (!isJson(body) || !Array.isArray(body['errors'])) return undefined;
  const errors: unknown[] = body['errors'];
  if (errors.length === 0) return undefined;
  const first = errors[0];
  const message = isJson(first) ? first['message'] : undefined;
  return typeof message === 'string' && message.trim() !== ''
    ? message.trim()
    : 'unknown error';
}

export function dataOf(answer: LinearAnswer): Record<string, unknown> {
  const refusal = refusalOf(answer);
  if (refusal?.error === 'BAD_TOKEN') {
    throw new LinearFailure(LINEAR_KEY_REFUSED);
  }
  if (refusal?.error === 'RATE_LIMITED') {
    throw new LinearFailure(LINEAR_RATE_LIMIT_REACHED);
  }
  const message = firstErrorMessage(answer.body);
  if (message !== undefined) {
    throw new LinearFailure(linearRefusedRequest(message));
  }
  const data = isJson(answer.body) ? answer.body['data'] : undefined;
  if (answer.status !== 200 || !isJson(data)) {
    throw new LinearFailure(LINEAR_UNREACHABLE);
  }
  return data;
}

export function linearClient({
  transport,
  key,
  timeoutMs = LINEAR_READ_TIMEOUT_MS,
  limit = LINEAR_REQUEST_LIMIT,
}: LinearClientOptions): LinearClient {
  let sent = 0;
  return {
    ask: async (query, variables) => {
      if (sent >= limit) throw new LinearFailure(LINEAR_TOO_MANY_REQUESTS);
      sent += 1;
      const answer = await askLinear(
        transport,
        { key, query, variables },
        timeoutMs,
      );
      if (answer === undefined) throw new LinearFailure(LINEAR_UNREACHABLE);
      return dataOf(answer);
    },
  };
}
