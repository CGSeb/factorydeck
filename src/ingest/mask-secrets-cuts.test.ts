import { describe, expect, it, vi } from 'vitest';
import { maskCompactJsonSecrets } from './mask-secrets.ts';
import {
  LINEAR_TIME_LIMIT_MS,
  LINEAR_TIME_TEST_TIMEOUT_MS,
} from '../test/linear-time.ts';

vi.setConfig({ testTimeout: LINEAR_TIME_TEST_TIMEOUT_MS });

function masked(content: string): string {
  return maskCompactJsonSecrets(JSON.stringify({ content }));
}

describe('quoted curl credentials whose closing quote may not be their end', () => {
  it.each(['-u ', '--user ', '--user=', '-u'])(
    'are hidden after %j',
    (flag) => {
      for (const credentials of [
        '"demo:fake-a\\"fake-b"',
        '"demo:\\"fake-b"',
        '"demo:fake-a\\" fake-b"',
        "'demo:fake-a'\\''fake-b'",
        "'demo:fake-a''fake-b'",
        '"demo:fake-a""fake-b"',
        '"demo:fake-a"fake-b',
        '"demo:fake-a":fake-b',
        '"demo user":fake-b',
        '"de\\"mo:fake-b"',
        "'de'mo:fake-b",
        'de"mo":fake-b',
        'demo":"fake-b',
        "$'demo:fake-a\\'fake-b'",
        '$"demo:fake-a fake-b"',
        '"demo:fake-a fake-b',
        "'demo:fake-a fake-b",
        '""demo:fake-b',
        '\\\\\\"demo:fake-b\\\\\\"',
        'demo:fake-a\\ fake-b',
      ]) {
        const output = masked(
          `curl ${flag}${credentials} https://example.test`,
        );
        expect({ credentials, sent: output.includes('fake') }).toEqual({
          credentials,
          sent: false,
        });
      }
    },
  );

  it.each([
    'curl -u "demo:fake-a" https://example.test',
    "curl -u 'demo:fake-a' https://example.test",
    'curl --user="demo:fake-a"; echo done',
  ])('leave what follows a clean quoted value in %j', (content) => {
    expect(masked(content)).toBe(
      JSON.stringify({ content: content.replace('demo:fake-a', '[secret]') }),
    );
  });
});

describe('a quoted assignment whose closing quote may not be its end', () => {
  it.each(['API_KEY=', 'password: ', '--token ', '"apiKey": '])(
    'is hidden after %j',
    (name) => {
      for (const value of [
        "'fake-a'\\''fake-b'",
        "'fake-a''fake-b'",
        '"fake-a""fake-b"',
        '"fake-a"fake-b',
        '"fake-a"+"fake-b"',
        '"fake-a".concat("fake-b")',
        '""fake-b',
        '"""fake-b"""',
        '"$KEY"fake-b',
        '"[secret]"fake-b',
        '"fake-a\\ fake-b"',
        '\\"fake-a\\\\\\"fake-b\\"',
        '\\"fake-a\\\\\\" fake-b\\"',
        '\\"fake-a\\"fake-b',
        '\\"\\"fake-b',
        '\\"$KEY\\"fake-b',
        "\\'fake-b\\'",
        '\\\\\\"fake-b\\\\\\"',
        "$'fake-b'",
        '$"fake-b"',
        '@"fake-b"',
        'f"fake-b"',
        "b'fake-b'",
        'rb"fake-b"',
        "N'fake-b'",
        'u8"fake-b"',
      ]) {
        const output = masked(`${name}${value}`);
        expect({ value, sent: output.includes('fake-b') }).toEqual({
          value,
          sent: false,
        });
      }
    },
  );

  it.each([
    'API_KEY="fake-a" PORT=3000',
    "f(key='fake-a', port=3000)",
    '{"token":"fake-a","port":3000}',
    '[token="fake-a"] port',
    '<a key="fake-a">port</a>',
    'token="fake-a"; port',
  ])('leaves what follows a clean quoted value in %j', (content) => {
    expect(masked(content)).toBe(
      JSON.stringify({ content: content.replace('fake-a', '[secret]') }),
    );
  });
});

describe('the search for a quote that may not end its value', () => {
  it.each([
    ['clean curl users', ' -u "a:b"'.repeat(550_000)],
    ['nested curl quotes', ` -u "a: ${"-u 'a:b' ".repeat(550_000)}"`],
    ['curl flags without a colon', `:${' -u x'.repeat(1_000_000)}`],
    ['clean quoted values', 'key="a" '.repeat(600_000)],
    ['backslashes before a value', `key=${'\\'.repeat(2_500_000)}`],
    ['prefixed values', 'key=rb '.repeat(700_000)],
  ])('takes linear time among %s', (_case, content) => {
    const json = JSON.stringify({ command: 'curl', content });
    const started = performance.now();
    maskCompactJsonSecrets(json);
    // real-time-ok: a regression to quadratic time is only visible as elapsed time; the limit sits far above the linear run
    expect(performance.now() - started).toBeLessThan(LINEAR_TIME_LIMIT_MS);
  });
});
