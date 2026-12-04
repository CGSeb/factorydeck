import { listenHost } from './browser-server.ts';

export function localOnly(
  env: Record<string, string | undefined>,
): Record<'FACTORYDECK_HOST' | 'FACTORYDECK_PUBLIC_URL', string> {
  return { FACTORYDECK_HOST: listenHost(env), FACTORYDECK_PUBLIC_URL: '' };
}
