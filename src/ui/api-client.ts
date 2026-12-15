export const SERVER_UNREACHABLE = 'Could not reach the server';

export const UNREACHABLE_MESSAGE =
  'Database unreachable. Try again in a moment.';

export const DATABASE_UNREACHABLE = UNREACHABLE_MESSAGE;

/** Seconds before an admin page asks again after the server refused it. */
export const REFUSED_RETRY_SECONDS = 10;

/** The `fetch` every loader uses unless a test hands it another. */
export const defaultFetch: typeof fetch = (...args) => fetch(...args);

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Whether a body is an `ok` or `unreachable` answer of a read-only route. */
export function isResponse<T>(body: unknown): body is T {
  return (
    typeof body === 'object' &&
    body !== null &&
    'status' in body &&
    (body.status === 'ok' || body.status === 'unreachable')
  );
}

/** The parsed body of a GET, or `undefined` when the request or the parse fails. */
export async function fetchJson(
  fetchImpl: typeof fetch,
  url: string,
): Promise<unknown> {
  try {
    const response = await fetchImpl(url);
    const body: unknown = await response.json();
    return body;
  } catch {
    return undefined;
  }
}

/** The answer of a request the server sent: its status and its parsed body. */
export interface Reply {
  status: number;
  body: unknown;
}

/** The server could not be reached at all. */
export const OFFLINE = 'offline';

export interface SendOptions {
  method?: string;
  /** Sent as the JSON body, with its content type. */
  json?: unknown;
}

function initOf({ method, json }: SendOptions): RequestInit | undefined {
  if (json !== undefined) {
    return {
      ...(method === undefined ? {} : { method }),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(json),
    };
  }
  return method === undefined ? undefined : { method };
}

async function bodyOf(response: Response): Promise<unknown> {
  try {
    const body: unknown = await response.json();
    return body;
  } catch {
    return undefined;
  }
}

/**
 * Sends one request and reads its body as JSON (`undefined` when it is not).
 * Resolves to {@link OFFLINE} when the request itself fails.
 */
export async function send(
  fetchImpl: typeof fetch,
  url: string,
  options: SendOptions = {},
): Promise<Reply | typeof OFFLINE> {
  const init = initOf(options);
  let response: Response;
  try {
    response = await (init === undefined
      ? fetchImpl(url)
      : fetchImpl(url, init));
  } catch {
    return OFFLINE;
  }
  return { status: response.status, body: await bodyOf(response) };
}

/** The non-empty `error` text of a refusal body. */
export function errorOf(body: unknown): string | undefined {
  if (!isRecord(body)) return undefined;
  const error = body['error'];
  return typeof error === 'string' && error !== '' ? error : undefined;
}

export interface Failed {
  status: 'failed';
  message: string;
}

export function failed(message: string = SERVER_UNREACHABLE): Failed {
  return { status: 'failed', message };
}

/** The database message on a 503, the server message otherwise. */
export function unreachableOf(status: number): string {
  return status === 503 ? DATABASE_UNREACHABLE : SERVER_UNREACHABLE;
}

/**
 * The failure of a refused request: the database message on a 503, else the
 * body's `error`, else the server message.
 */
export function failureOf(reply: Reply): Failed {
  if (reply.status === 503) return failed(DATABASE_UNREACHABLE);
  return failed(errorOf(reply.body) ?? SERVER_UNREACHABLE);
}

export interface Refused {
  status: 'refused';
  refreshSeconds: number;
}

export interface Unreachable {
  status: 'unreachable';
  refreshSeconds: number;
}

/** Answers a 403 with a refused view that asks again later. */
export function refusedOn403(status: number): Refused | undefined {
  return status === 403
    ? { status: 'refused', refreshSeconds: REFUSED_RETRY_SECONDS }
    : undefined;
}

export interface AdminViewOptions<Early> {
  /** A view for a status the route answers before its body, such as a 403. */
  early?: (status: number) => Early | undefined;
}

/**
 * Loads an admin list route: `undefined` on any status but 200 and 503 or on a
 * body without `refreshSeconds`, the unreachable view on an `unreachable`
 * body, and `parseOk` for the rest.
 */
export async function fetchAdminView<Ok, Early = never>(
  fetchImpl: typeof fetch,
  url: string,
  parseOk: (
    body: Record<string, unknown>,
    refreshSeconds: number,
  ) => Ok | undefined,
  { early }: AdminViewOptions<Early> = {},
): Promise<Ok | Unreachable | Early | undefined> {
  try {
    const response = await fetchImpl(url);
    const answered = early?.(response.status);
    if (answered !== undefined) return answered;
    if (response.status !== 200 && response.status !== 503) return undefined;
    const body: unknown = await response.json();
    if (!isRecord(body) || typeof body['refreshSeconds'] !== 'number') {
      return undefined;
    }
    const refreshSeconds = body['refreshSeconds'];
    if (body['status'] === 'unreachable') {
      return { status: 'unreachable', refreshSeconds };
    }
    return parseOk(body, refreshSeconds);
  } catch {
    return undefined;
  }
}
