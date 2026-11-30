import { describe, expect, it } from 'vitest';
import { listenError } from './listen.ts';

function failure(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(`listen ${code}`), { code });
}

describe('listenError', () => {
  it.each([
    [
      'EADDRINUSE',
      '127.0.0.1',
      'Port 4317 is already in use. Set FACTORYDECK_PORT in .env.',
    ],
    [
      'EADDRNOTAVAIL',
      '192.0.2.1',
      'Address 192.0.2.1 is not available on this machine. Set FACTORYDECK_HOST in .env.',
    ],
    [
      'EAFNOSUPPORT',
      '::',
      'Address :: needs IPv6, which is not available on this machine. Set FACTORYDECK_HOST in .env.',
    ],
    [
      'EAFNOSUPPORT',
      '::1',
      'Address ::1 needs IPv6, which is not available on this machine. Set FACTORYDECK_HOST in .env.',
    ],
  ])('words %s on %s', (code, host, message) => {
    expect(listenError(failure(code), host, 4317).message).toBe(message);
  });

  it('keeps any other error as it is', () => {
    const error = failure('EACCES');
    expect(listenError(error, '0.0.0.0', 80)).toBe(error);
  });
});
