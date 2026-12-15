import type { Env } from '../config/env.ts';
import { withoutTrailing } from '../text/trailing.ts';
import { isSemVer } from './semver.ts';

export const CHECK_AFTER_SUCCESS_MS = 6 * 60 * 60 * 1000;
export const CHECK_AFTER_FAILURE_MS = 60 * 60 * 1000;
export const CHECK_TIMEOUT_MS = 10_000;
export const MAX_ANSWER_BYTES = 64 * 1024;
export const FAILURE_PREFIX =
  'Could not check the latest factorydeck CLI version: ';

const TIMED_OUT = Symbol('timed out');
const STOPPED = Symbol('stopped');

export interface CliLatest {
  version: () => string | null;
  stop: () => void;
}

export interface CliLatestCheckOptions {
  registry: string;
  fetch: typeof globalThis.fetch;
  log: (line: string) => void;
}

type Outcome =
  | { status: 'found'; version: string }
  | { status: 'failed'; reason: string }
  | { status: 'stopped' };

export function distTagsUrl(registry: string): string {
  return `${withoutTrailing(registry, '/')}/-/package/factorydeck/dist-tags`;
}

async function boundedText(response: Response): Promise<string | undefined> {
  const reader = response.body?.getReader();
  if (reader === undefined) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_ANSWER_BYTES) {
      await reader.cancel().catch(() => undefined);
      return undefined;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

function latestOf(text: string): string | undefined {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    Array.isArray(body) ||
    !('latest' in body) ||
    typeof body.latest !== 'string'
  ) {
    return undefined;
  }
  const trimmed = body.latest.trim();
  return isSemVer(trimmed) ? trimmed : undefined;
}

function interrupted(signal: AbortSignal, host: string): Outcome {
  if (signal.reason === STOPPED) return { status: 'stopped' };
  if (signal.reason === TIMED_OUT) {
    return {
      status: 'failed',
      reason: `no answer from ${host} within ${String(CHECK_TIMEOUT_MS / 1000)} s`,
    };
  }
  return { status: 'failed', reason: `could not reach ${host}` };
}

async function fetchLatest(
  options: CliLatestCheckOptions,
  host: string,
  signal: AbortSignal,
): Promise<Outcome> {
  let response: Response;
  try {
    response = await options.fetch(distTagsUrl(options.registry), {
      headers: {
        accept: 'application/json',
        'user-agent': 'factorydeck-server',
      },
      credentials: 'omit',
      redirect: 'follow',
      signal,
    });
  } catch {
    return interrupted(signal, host);
  }
  if (response.status !== 200) {
    await response.body?.cancel().catch(() => undefined);
    return {
      status: 'failed',
      reason: `${host} answered ${String(response.status)}`,
    };
  }
  let text: string | undefined;
  try {
    text = await boundedText(response);
  } catch {
    return interrupted(signal, host);
  }
  const version = text === undefined ? undefined : latestOf(text);
  return version === undefined
    ? { status: 'failed', reason: `${host} gave an invalid answer` }
    : { status: 'found', version };
}

export function startCliLatestCheck(options: CliLatestCheckOptions): CliLatest {
  const host = new URL(options.registry).host;
  let latest: string | null = null;
  let failing = false;
  let stopped = false;
  let next: NodeJS.Timeout | undefined;
  let running: AbortController | undefined;

  function schedule(delayMs: number): void {
    next = setTimeout(() => void check(), delayMs);
    next.unref();
  }

  async function check(): Promise<void> {
    const controller = new AbortController();
    running = controller;
    const timeout = setTimeout(() => {
      controller.abort(TIMED_OUT);
    }, CHECK_TIMEOUT_MS);
    timeout.unref();
    const outcome = await fetchLatest(options, host, controller.signal);
    clearTimeout(timeout);
    running = undefined;
    if (stopped || outcome.status === 'stopped') return;
    if (outcome.status === 'found') {
      latest = outcome.version;
      failing = false;
      schedule(CHECK_AFTER_SUCCESS_MS);
      return;
    }
    if (!failing) options.log(`${FAILURE_PREFIX}${outcome.reason}`);
    failing = true;
    schedule(CHECK_AFTER_FAILURE_MS);
  }

  void check();
  return {
    version: () => latest,
    stop: () => {
      stopped = true;
      clearTimeout(next);
      running?.abort(STOPPED);
    },
  };
}

export function fixedCliLatest(version: string | null): CliLatest {
  return { version: () => version, stop: () => undefined };
}

let pinnedVersion: string | null = null;

export function pinCliLatestVersion(version: string): void {
  pinnedVersion = version;
}

export function pinnedCliLatestVersion(): string | null {
  return pinnedVersion;
}

export function cliLatestOf(
  env: Pick<Env, 'FACTORYDECK_CLI_UPDATE_CHECK' | 'FACTORYDECK_NPM_REGISTRY'>,
  {
    fetch,
    log,
    pinned,
  }: Pick<CliLatestCheckOptions, 'fetch' | 'log'> & { pinned: string | null },
): CliLatest {
  if (pinned !== null || env.FACTORYDECK_CLI_UPDATE_CHECK === 'off') {
    return fixedCliLatest(pinned);
  }
  return startCliLatestCheck({
    registry: env.FACTORYDECK_NPM_REGISTRY,
    fetch,
    log,
  });
}

export function serverCliLatest(
  env: Pick<Env, 'FACTORYDECK_CLI_UPDATE_CHECK' | 'FACTORYDECK_NPM_REGISTRY'>,
): CliLatest {
  return cliLatestOf(env, {
    fetch: globalThis.fetch,
    log: (line) => console.error(line),
    pinned: pinnedVersion,
  });
}
