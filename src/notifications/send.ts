import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const SEND_TIMEOUT_MS = 10_000;
export const TIMED_OUT = 'Timed out after 10 s';
export const REDIRECTED = 'Redirected to another address';
export const MAX_ERROR = 200;
const MAX_BODY_LINE = 100;
export const MAX_BODY_READ = 16_384;
const MAX_RETRY_AFTER = 300;

export type SendResult =
  | { ok: true }
  | { ok: false; error: string; retry: boolean; retryAfterSeconds?: number };

export interface Sender {
  fetch: typeof globalThis.fetch;
  userAgent: string;
  timeout: () => AbortSignal;
}

export function appVersion(): string {
  const file = join(import.meta.dirname, '..', '..', 'package.json');
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
  const version =
    typeof parsed === 'object' && parsed !== null && 'version' in parsed
      ? parsed.version
      : undefined;
  return typeof version === 'string' ? version : 'unknown';
}

export function defaultSender(version: string = appVersion()): Sender {
  return {
    fetch: (input, init) => globalThis.fetch(input, init),
    userAgent: `FactoryDeck/${version}`,
    timeout: () => AbortSignal.timeout(SEND_TIMEOUT_MS),
  };
}

function withoutUrl(text: string, url: string): string {
  return text.replaceAll(url, '…').slice(0, MAX_ERROR);
}

function ownCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  if ('code' in error && typeof error.code === 'string') return error.code;
  return error instanceof Error ? error.message : undefined;
}

function codeOf(error: unknown): string {
  const cause =
    error instanceof Error && error.cause !== undefined
      ? ownCode(error.cause)
      : undefined;
  return cause ?? ownCode(error) ?? 'unknown error';
}

function retryAfter(response: Response): number | undefined {
  const value = response.headers.get('retry-after')?.trim() ?? '';
  if (!/^[0-9]+$/.test(value)) return undefined;
  const seconds = Number(value);
  return seconds >= 1 && seconds <= MAX_RETRY_AFTER ? seconds : undefined;
}

async function bodyStart(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (reader === undefined) return '';
  const decoder = new TextDecoder();
  let text = '';
  const read = async (): Promise<void> => {
    while (text.length < MAX_BODY_READ) {
      const chunk = await reader.read();
      if (chunk.done) return;
      text += decoder.decode(chunk.value, { stream: true });
    }
  };
  await read().catch(() => undefined);
  await reader.cancel().catch(() => undefined);
  return text;
}

async function firstLine(response: Response, url: string): Promise<string> {
  const text = await bodyStart(response);
  const line = (text.trim().split(/\r?\n/)[0] ?? '').trim();
  return line.replaceAll(url, '…').slice(0, MAX_BODY_LINE);
}

async function failure(response: Response, url: string): Promise<SendResult> {
  const { status } = response;
  const line = await firstLine(response, url);
  const error = line === '' ? `HTTP ${status}` : `HTTP ${status}: ${line}`;
  if (status === 429) {
    const seconds = retryAfter(response);
    return seconds === undefined
      ? { ok: false, error, retry: true }
      : { ok: false, error, retry: true, retryAfterSeconds: seconds };
  }
  return { ok: false, error, retry: status >= 500 };
}

async function answered(response: Response, url: string): Promise<SendResult> {
  if (response.status >= 200 && response.status < 300) {
    await response.body?.cancel().catch(() => undefined);
    return { ok: true };
  }
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel().catch(() => undefined);
    return { ok: false, error: REDIRECTED, retry: false };
  }
  return failure(response, url);
}

export async function send(
  sender: Sender,
  url: string,
  body: string,
): Promise<SendResult> {
  const signal = sender.timeout();
  try {
    const response = await sender.fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': sender.userAgent,
      },
      body,
      redirect: 'manual',
      signal,
    });
    const result = await answered(response, url);
    return result.ok
      ? result
      : { ...result, error: withoutUrl(result.error, url) };
  } catch (error) {
    if (signal.aborted) return { ok: false, error: TIMED_OUT, retry: true };
    const error_ = `Could not connect: ${codeOf(error)}`;
    return { ok: false, error: withoutUrl(error_, url), retry: true };
  }
}
