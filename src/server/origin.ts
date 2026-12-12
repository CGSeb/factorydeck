import type { Context } from 'hono';
import { overHttps } from './auth-routes.ts';

export function originOf(c: Context, publicUrl: string | undefined): string {
  if (publicUrl !== undefined) return publicUrl;
  const url = new URL(c.req.url);
  const host = c.req.header('host') ?? url.host;
  return `${overHttps(c) ? 'https' : 'http'}://${host}`;
}
