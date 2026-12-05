import { describe, expect, it, vi } from 'vitest';
import { maskCompactJsonSecrets, maskSecrets } from './mask-secrets.ts';
import {
  LINEAR_TIME_LIMIT_MS,
  LINEAR_TIME_TEST_TIMEOUT_MS,
} from '../test/linear-time.ts';

vi.setConfig({ testTimeout: LINEAR_TIME_TEST_TIMEOUT_MS });

describe('a secret next to an escaped quote', () => {
  it.each([
    ['API_KEY=\\"fake-abc123', 'API_KEY=\\"[secret]\\"'],
    ['API_KEY=\\"fake-abc123\\"', 'API_KEY=\\"[secret]\\"'],
    ['password="fake-a\\"fake-b"', 'password="[secret]"'],
    [
      'curl -u "demo-user:fake-pass" https://example.test',
      'curl -u "[secret]" https://example.test',
    ],
  ])(
    'is masked in the compact JSON of a file holding %j',
    (content, masked) => {
      expect(maskCompactJsonSecrets(JSON.stringify({ content }))).toBe(
        JSON.stringify({ content: masked }),
      );
    },
  );
});

const GITHUB_TOKEN = `ghp_${'a1B2'.repeat(9)}`;
const PEM_BEGIN = '-----BEGIN PRIVATE KEY-----';
const PEM_END = '-----END PRIVATE KEY-----';

function masked(input: unknown): string {
  return maskCompactJsonSecrets(JSON.stringify(input));
}

describe('the decoded strings of a compact JSON', () => {
  it.each(['\t', '\b', '\f', '\u000B'])(
    'hide a token written after the control character %j',
    (control) => {
      expect(masked({ content: `${control}${GITHUB_TOKEN}` })).toBe(
        JSON.stringify({ content: `${control}[secret]` }),
      );
    },
  );

  it('are masked as keys too', () => {
    expect(masked({ [GITHUB_TOKEN]: 'app' })).toBe(
      JSON.stringify({ '[secret]': 'app' }),
    );
  });

  it('keep the layout and the escapes of what holds no secret', () => {
    const json = '{ "a\\u0041" : "x\\/y" , "n" : [ 1.50 , true , null ] }';
    expect(maskCompactJsonSecrets(json)).toBe(json);
  });

  it.each([
    'API_KEY=',
    "API_KEY='",
    'API_KEY="',
    'API_KEY=\\"',
    'API_KEY=${',
    '--token ',
    'curl -u "demo-user:',
    'Authorization: Bearer ',
  ])('hide the secret field that follows a string ending in %j', (first) => {
    const output = masked({ first, password: 'fake-abc123', name: 'app' });
    expect(output).not.toContain('fake-abc123');
  });
});

describe('a field of a compact JSON named like a secret', () => {
  it.each([
    [{ password: 'fake a\nfake b' }, { password: '[secret]' }],
    [{ 'x api key': 'fake-abc123' }, { 'x api key': '[secret]' }],
    [{ 'a"token': 'fake-abc123' }, { 'a"token': '[secret]' }],
    [{ api_key: 123_456 }, { api_key: '[secret]' }],
    [
      { token: true, secret: null },
      { token: '[secret]', secret: '[secret]' },
    ],
    [
      [{ a: [{ password: 'fake-abc123' }, 'app'] }, 'app'],
      [{ a: [{ password: '[secret]' }, 'app'] }, 'app'],
    ],
    [
      ['--token', 'fake-abc123', '--env', 'prod'],
      ['--token', '[secret]', '--env', 'prod'],
    ],
    [
      { args: ['--api-key', 42, 'x'], n: 1 },
      { args: ['--api-key', '[secret]', 'x'], n: 1 },
    ],
    [
      ['--password', ['fake-abc123'], 'x'],
      ['--password', ['[secret]'], 'x'],
    ],
    [
      { token: '', key: '$KEY', secret: '${KEY}', password: '[secret]' },
      { token: '', key: '$KEY', secret: '${KEY}', password: '[secret]' },
    ],
    [
      { token: `\${A:=${GITHUB_TOKEN}}`, password: '${A:-fake-abc123}' },
      { token: '[secret]', password: '[secret]' },
    ],
  ])('is masked in %j', (input, expected) => {
    expect(masked(input)).toBe(JSON.stringify(expected));
  });
});

describe('an array or an object under a field named like a secret', () => {
  it.each([
    [
      { api_key: ['fake-a', 7, ['fake-b']], name: 'app' },
      '{"api_key":[secret]"[secret]","[secret]",["[secret]"]],"name":"app"}',
    ],
    [
      { key: { name: 'app', token: 'fake-abc123' }, other: [1] },
      '{"key":[secret]"[secret]":"[secret]","[secret]":"[secret]"},"other":[1]}',
    ],
  ])('is masked, with the bracket the text rules hide, in %j', (input, out) => {
    expect(masked(input)).toBe(out);
  });
});

describe('a key named like a secret before punctuation', () => {
  it('is masked as such', () => {
    expect(
      masked({
        'api_key ': 'fake-a',
        '"secret"?': 'fake-b',
        'token:': 'fake-c',
      }),
    ).toBe(
      '{"api_key ":"[secret]","\\"secret\\"?":"[secret]","token:"[secret]"[secret]"}',
    );
  });
});

describe('what goes from one string of a compact JSON to the next', () => {
  it('is a PEM block, up to its end line', () => {
    expect(
      masked({
        lines: [PEM_BEGIN, 'fake-abc123', 42, `${PEM_END} done`, 'app'],
      }),
    ).toBe('{"lines":["[secret] done","app"]}');
  });

  it('is a PEM block without its end line, up to the end of the JSON', () => {
    expect(masked({ a: PEM_BEGIN, fake: 'fake-abc123' })).toBe(
      '{"a":"[secret]',
    );
  });

  it('is a curl command, to every later line', () => {
    expect(
      masked({
        command: 'curl\n',
        args: '-s -u demo-user:fake-a',
        next: 'x\n--user=demo-user:fake-b',
      }),
    ).toBe(
      JSON.stringify({
        command: 'curl\n',
        args: '-s -u [secret]',
        next: 'x\n--user=[secret]',
      }),
    );
  });

  it('leaves -u as it is in a JSON without curl', () => {
    const input = { args: ['git', 'push', '-u', 'origin', '-u a:b'] };
    expect(masked(input)).toBe(JSON.stringify(input));
  });
});

describe('a compact JSON that is unusual', () => {
  it.each([
    '{"password":"fake-abc123',
    '{"password":"fake-abc123",}',
    "password='fake-abc123'",
  ])('is masked as plain text when it is not valid JSON: %j', (text) => {
    expect(maskCompactJsonSecrets(text)).toBe(maskSecrets(text));
    expect(maskCompactJsonSecrets(text)).not.toContain('fake');
  });

  it('is masked when it is deeply nested', () => {
    const depth = 500_000;
    const json = `${'{"key":['.repeat(depth)}"fake-abc123"${']}'.repeat(depth)}`;
    expect(maskCompactJsonSecrets(json).includes('fake')).toBe(false);
  });

  it.each([
    ['one string of quotes', { content: '"'.repeat(2_500_000) }],
    ['one string of backslashes', { content: '\\'.repeat(2_500_000) }],
    ['one string of control characters', { content: '\u0001'.repeat(850_000) }],
    ['one string of line ends', { content: 'KEY=\r\n'.repeat(500_000) }],
    ['short strings', Array.from({ length: 1_250_000 }, () => 'a')],
    [
      'numbers of a secret field',
      { key: Array.from({ length: 500_000 }, () => 1) },
    ],
    [
      'quoted curl users without their end',
      { content: `curl -u '${':'.repeat(5_000_000)}` },
    ],
    ['unclosed references', { content: 'key=${;'.repeat(700_000) }],
  ])('of about 5 MB of %s is masked in linear time', (_case, input) => {
    const json = JSON.stringify(input);
    const started = performance.now();
    maskCompactJsonSecrets(json);
    // real-time-ok: a regression to quadratic time is only visible as elapsed time; the limit sits far above the linear run
    expect(performance.now() - started).toBeLessThan(LINEAR_TIME_LIMIT_MS);
  });
});

describe('the plain rules that a compact JSON now reaches', () => {
  it.each([
    [
      'colons after an unclosed double quote',
      `curl -u "${':'.repeat(5_000_000)}`,
    ],
    [
      'colons after an unclosed single quote',
      `curl -u '${':'.repeat(5_000_000)}`,
    ],
    ['unclosed references', 'key=${;'.repeat(700_000)],
    ['unclosed quoted references', 'key=${"'.repeat(700_000)],
  ])('mask about 5 MB of %s in linear time', (_case, text) => {
    const started = performance.now();
    maskSecrets(text);
    // real-time-ok: a regression to quadratic time is only visible as elapsed time; the limit sits far above the linear run
    expect(performance.now() - started).toBeLessThan(LINEAR_TIME_LIMIT_MS);
  });

  it.each([
    ['KEY=${a;b} x', 'KEY=${a;b} x'],
    ['KEY=${a b} key=${c}', 'KEY=[secret] b} key=${c}'],
    ['KEY=${a;key=${b c', 'KEY=[secret];key=[secret] c'],
  ])('still end a reference as before in %j', (text, expected) => {
    expect(maskSecrets(text)).toBe(expected);
  });
});
