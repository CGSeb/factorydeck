import { isIP } from 'node:net';
import type { Hono } from 'hono';
import { listen } from './listen.ts';

export const DEFAULT_HOST = '127.0.0.1';

export interface InstanceAddress {
  host: string;
  publicUrl: string | undefined;
}

function shown(value: string): string {
  return value.replaceAll(/\p{Cc}/gu, (character) =>
    JSON.stringify(character).slice(1, -1),
  );
}

function trimmed(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function hostOf(raw: unknown): string {
  const value = trimmed(raw);
  if (value === '') return DEFAULT_HOST;
  if (isIP(value) === 0) {
    throw new Error(
      `FACTORYDECK_HOST must be an IP address, not ${shown(value)}.`,
    );
  }
  return value;
}

export function publicUrlOf(raw: unknown): string | undefined {
  const value = trimmed(raw);
  if (value === '') return undefined;
  const refused = new Error(
    `FACTORYDECK_PUBLIC_URL must be an http:// or https:// URL with no path, query or credentials, not ${shown(value)}.`,
  );
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw refused;
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.href !== `${url.origin}/`
  ) {
    throw refused;
  }
  return url.origin;
}

export function instanceAddress(raw: Record<string, unknown>): InstanceAddress {
  const host = hostOf(raw['FACTORYDECK_HOST']);
  return { host, publicUrl: publicUrlOf(raw['FACTORYDECK_PUBLIC_URL']) };
}

export function hostPort(host: string, port: number): string {
  return isIP(host) === 6 ? `[${host}]:${port}` : `${host}:${port}`;
}

export function startLine(
  { host, publicUrl }: InstanceAddress,
  port: number,
): string {
  const listening = hostPort(host, port);
  return publicUrl === undefined
    ? `FactoryDeck on http://${listening}`
    : `FactoryDeck on ${publicUrl} (listening on ${listening})`;
}

export function securesCookies(publicUrl: string | undefined): boolean {
  return publicUrl?.startsWith('https:') ?? false;
}

export async function listenAndAnnounce(
  app: Pick<Hono, 'fetch'>,
  address: InstanceAddress,
  port: number,
  onClose: () => void,
): Promise<void> {
  const server = await listen(app, address.host, port);
  server.once('close', onClose);
  console.log(startLine(address, port));
}
