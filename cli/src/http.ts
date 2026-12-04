export type Answer =
  { reached: true; status: number; body: unknown } | { reached: false };

export interface Http {
  fetch: typeof fetch;
  timeoutMs: number;
}

export interface Call {
  method: 'GET' | 'POST';
  body?: unknown;
  token?: string;
  runner?: string | undefined;
  signal?: AbortSignal;
}

export const RUNNER_NAME_HEADER = 'x-factorydeck-runner';

export function runnerHeader(
  runner: string | undefined,
): Record<string, string> {
  return runner === undefined ? {} : { [RUNNER_NAME_HEADER]: runner };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function headersOf(call: Call): Record<string, string> {
  return {
    accept: 'application/json',
    ...(call.body === undefined ? {} : { 'content-type': 'application/json' }),
    ...(call.token === undefined
      ? {}
      : { authorization: `Bearer ${call.token}` }),
    ...runnerHeader(call.runner),
  };
}

export async function request(
  http: Http,
  url: string,
  call: Call,
): Promise<Answer> {
  try {
    const response = await http.fetch(url, {
      method: call.method,
      headers: headersOf(call),
      body: call.body === undefined ? null : JSON.stringify(call.body),
      redirect: 'manual',
      signal:
        call.signal === undefined
          ? AbortSignal.timeout(http.timeoutMs)
          : AbortSignal.any([AbortSignal.timeout(http.timeoutMs), call.signal]),
    });
    const text = await response.text();
    return { reached: true, status: response.status, body: parseJson(text) };
  } catch {
    return { reached: false };
  }
}

export function errorOf(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || !('error' in body)) {
    return undefined;
  }
  return typeof body.error === 'string' ? body.error : undefined;
}
