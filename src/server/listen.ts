import { type ServerType, serve } from '@hono/node-server';
import type { Hono } from 'hono';

export function listenError(
  error: NodeJS.ErrnoException,
  host: string,
  port: number,
): Error {
  if (error.code === 'EADDRINUSE') {
    return new Error(
      `Port ${port} is already in use. Set FACTORYDECK_PORT in .env.`,
    );
  }
  if (error.code === 'EADDRNOTAVAIL') {
    return new Error(
      `Address ${host} is not available on this machine. Set FACTORYDECK_HOST in .env.`,
    );
  }
  if (error.code === 'EAFNOSUPPORT') {
    return new Error(
      `Address ${host} needs IPv6, which is not available on this machine. Set FACTORYDECK_HOST in .env.`,
    );
  }
  return error;
}

export function listen(
  app: Pick<Hono, 'fetch'>,
  host: string,
  port: number,
): Promise<ServerType> {
  return new Promise((resolve, reject) => {
    const server = serve({ fetch: app.fetch, hostname: host, port }, () =>
      resolve(server),
    );
    server.once('error', (error: NodeJS.ErrnoException) => {
      reject(listenError(error, host, port));
    });
  });
}
