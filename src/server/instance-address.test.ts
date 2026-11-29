import { describe, expect, it } from 'vitest';
import {
  hostOf,
  hostPort,
  instanceAddress,
  publicUrlOf,
  startLine,
} from './instance-address.ts';

const URL_REFUSED = (value: string) =>
  `FACTORYDECK_PUBLIC_URL must be an http:// or https:// URL with no path, query or credentials, not ${value}.`;

describe('hostOf', () => {
  it.each([
    [undefined, '127.0.0.1'],
    ['', '127.0.0.1'],
    ['   ', '127.0.0.1'],
    ['0.0.0.0', '0.0.0.0'],
    [' 192.168.1.20 ', '192.168.1.20'],
    ['::', '::'],
    ['::1', '::1'],
    ['fe80::1', 'fe80::1'],
  ])('reads %j as %s', (raw, host) => {
    expect(hostOf(raw)).toBe(host);
  });

  it.each(['localhost', 'deck.example.test', '[::1]', '256.0.0.1', '1.2.3'])(
    'refuses %s',
    (raw) => {
      expect(() => hostOf(raw)).toThrow(
        `FACTORYDECK_HOST must be an IP address, not ${raw}.`,
      );
    },
  );
});

describe('publicUrlOf', () => {
  it.each([
    [undefined, undefined],
    ['', undefined],
    ['  ', undefined],
    ['https://deck.example.test', 'https://deck.example.test'],
    ['https://deck.example.test/', 'https://deck.example.test'],
    [' HTTPS://Deck.Example.TEST/ ', 'https://deck.example.test'],
    ['https://deck.example.test:443', 'https://deck.example.test'],
    ['http://deck.example.test:80/', 'http://deck.example.test'],
    ['http://192.168.1.20:4317', 'http://192.168.1.20:4317'],
    ['http://[::1]:4317', 'http://[::1]:4317'],
    ['https://déck.example.test', 'https://xn--dck-bma.example.test'],
  ])('keeps the origin of %j: %s', (raw, origin) => {
    expect(publicUrlOf(raw)).toBe(origin);
  });

  it.each([
    'deck.example.test',
    'ftp://deck.example.test',
    'javascript:alert(1)',
    'https://deck.example.test/factorydeck',
    'https://deck.example.test//',
    'https://deck.example.test/?',
    'https://deck.example.test?a=1',
    'https://deck.example.test/#top',
    'https://deck.example.test#',
    'https://ada@deck.example.test',
    'https://ada:secret@deck.example.test',
    'https://',
  ])('refuses %s', (raw) => {
    expect(() => publicUrlOf(raw)).toThrow(URL_REFUSED(raw));
  });

  it('names a value with control characters on one line', () => {
    expect(() => hostOf('1.2.3.4\nx')).toThrow(
      'FACTORYDECK_HOST must be an IP address, not 1.2.3.4\\nx.',
    );
    expect(() => publicUrlOf('http://a.test\n/x\t')).toThrow(
      URL_REFUSED('http://a.test\\n/x'),
    );
  });

  it('names the trimmed value', () => {
    expect(() => publicUrlOf('  deck.example.test ')).toThrow(
      URL_REFUSED('deck.example.test'),
    );
  });
});

describe('instanceAddress', () => {
  it('defaults to 127.0.0.1 with no public URL', () => {
    expect(instanceAddress({})).toEqual({
      host: '127.0.0.1',
      publicUrl: undefined,
    });
  });

  it('reports the host first when both are invalid', () => {
    expect(() =>
      instanceAddress({
        FACTORYDECK_HOST: 'localhost',
        FACTORYDECK_PUBLIC_URL: 'deck.example.test',
      }),
    ).toThrow('FACTORYDECK_HOST must be an IP address, not localhost.');
  });
});

describe('startLine', () => {
  it.each([
    [
      { host: '127.0.0.1', publicUrl: undefined },
      'FactoryDeck on http://127.0.0.1:4317',
    ],
    [{ host: '::1', publicUrl: undefined }, 'FactoryDeck on http://[::1]:4317'],
    [
      { host: '0.0.0.0', publicUrl: 'https://deck.example.test' },
      'FactoryDeck on https://deck.example.test (listening on 0.0.0.0:4317)',
    ],
    [
      { host: '::', publicUrl: 'https://deck.example.test' },
      'FactoryDeck on https://deck.example.test (listening on [::]:4317)',
    ],
  ])('writes %j as %s', (address, line) => {
    expect(startLine(address, 4317)).toBe(line);
  });

  it('brackets only IPv6 hosts', () => {
    expect(hostPort('10.0.0.5', 80)).toBe('10.0.0.5:80');
    expect(hostPort('fe80::1', 80)).toBe('[fe80::1]:80');
  });
});
