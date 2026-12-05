import { describe, expect, it, vi } from 'vitest';
import { maskCompactJsonSecrets } from './mask-secrets.ts';
import {
  LINEAR_TIME_LIMIT_MS,
  LINEAR_TIME_TEST_TIMEOUT_MS,
} from '../test/linear-time.ts';

vi.setConfig({ testTimeout: LINEAR_TIME_TEST_TIMEOUT_MS });

function masked(input: unknown): string {
  return maskCompactJsonSecrets(JSON.stringify(input));
}

describe('what the text rules hide in the JSON encoding', () => {
  it.each([
    [{ content: 'API_KEY=fake-a\tfake-b' }, '{"content":"API_KEY=[secret]"}'],
    [
      { content: 'x"token": "fake-abc123"' },
      '{"content":"x\\"token\\": \\"[secret]\\""}',
    ],
    [
      { content: 'token:="token":secret="fake-abc123' },
      '{"content":"token:[secret]\\"token\\":[secret]\\"[secret]"}',
    ],
    [
      { old_string: "token='", new_string: 'fake-abc123' },
      '{"old_string":"token=\'[secret]',
    ],
    [['API_KEY=', 123_456], '["API_KEY="[secret]'],
    [['psql://demo-user:', 'fake-abc123@db.test'], '["psql://[secret]"]'],
    [{ content: 'PASSWORD=$abc"' }, '{"content":"PASSWORD=[secret]\\""}'],
    [
      { content: 'curl -u admin:"fake-abc123"' },
      '{"content":"curl -u [secret]"}',
    ],
  ])('stays hidden in %j', (input, expected) => {
    const output = masked(input);
    expect(output).toBe(expected);
    expect(output).not.toMatch(/fake-b|abc123|123456|\$abc|admin/);
  });
});

describe('an object under a field named like a secret', () => {
  it.each([
    { password: { value: 'fake-abc123' } },
    { password: { 'fake-abc123': true } },
    { credentials_key: { list: [{ value: 'fake-abc123' }], n: 987_654 } },
  ])('has its keys and values masked in %j', (input) => {
    expect(masked(input)).not.toMatch(/fake|value|987654/);
  });

  it('leaves the fields after it as they are', () => {
    expect(
      masked([{ token: { a: 'fake-abc123' } }, { name: 'app' }]),
    ).toContain('},{"name":"app"}]');
  });
});

describe('a value split from the text that announces it', () => {
  it.each([
    { command: 'curl', args: '-u demo-user:fake-pass' },
    { command: 'curl', args: '--user=demo-user:fake-pass' },
    { command: 'curl', args: '--user demo-user:fake-pass' },
    { args: '-u demo-user:fake-pass', command: 'curl' },
    { command: 'curl', args: '-u "demo-user:fake-pass"' },
    ['curl', '-u', 'demo-user:fake-pass'],
    ['curl -s --user', 'demo-user:fake-pass'],
    { command: 'curl', options: { '-u': 'demo-user:fake-pass' } },
    ['--token', 'fake-pass'],
    ['deploy --api-key', 'fake-pass'],
    ['API_KEY=', 'fake-pass'],
    ['password:', 'fake-pass'],
    ["secret='", 'fake-pass'],
    ['-H', 'Authorization: Bearer', 'fake-pass'],
    { prefix: 'client_secret = ', value: 'fake-pass' },
    ['curl -u demo-user:', 'fake-pass'],
    ['curl -u \\"', 'demo-user:fake-pass'],
    ["curl --user=\\\\\\'", 'demo-user:fake-pass'],
    ["curl -u $'", 'demo-user:fake-pass'],
    ["API_KEY=\\'", 'fake-pass'],
    ['API_KEY=f"', 'fake-pass'],
    ['curl -u "', 'demo-user:fake-pass'],
    ['curl --user="demo-user:', 'fake-pass'],
    ['psql postgres://demo-user:', 'fake-pass'],
    { content: 'password=\\"fake-a"fake-pass' },
    { content: 'curl -u demo-user:"fake-pass" x' },
    { content: "curl --user=demo-user:fake'fake-pass'" },
    { content: 'curl -u "demo-user":fake-pass' },
    { content: 'curl -u \\"demo-user:fake-pass\\" x' },
    { content: 'API_KEY=\\"" > f; export OTHER=fake-pass' },
  ])('is masked in %j', (input) => {
    expect(masked(input)).not.toContain('fake-pass');
  });

  it('masks that value only', () => {
    expect(masked(['--token', 'fake-pass', 'app'])).toBe(
      '["--token","[secret]","app"]',
    );
  });
});

describe('a bare quote inside an escaped-quote value of a string', () => {
  it.each([
    ['unquoted curl credentials', `curl -u '${'a'.repeat(5_000_000)}`],
    ['backslashes after -u', `curl -u ${'\\'.repeat(2_500_000)}`],
    ['curl users cut by a quote', ' -u a:"'.repeat(700_000)],
  ])('is found in linear time among %s', (_case, content) => {
    const json = JSON.stringify({ command: 'curl', content });
    const started = performance.now();
    maskCompactJsonSecrets(json);
    // real-time-ok: a regression to quadratic time is only visible as elapsed time; the limit sits far above the linear run
    expect(performance.now() - started).toBeLessThan(LINEAR_TIME_LIMIT_MS);
  });

  it('hides the rest of its line only', () => {
    expect(masked({ a: 'KEY=\\"x"fake-abc123\nPORT=3000', b: 'app' })).toBe(
      JSON.stringify({ a: 'KEY=\\"[secret]\nPORT=3000', b: 'app' }),
    );
  });
});

describe('a very long value', () => {
  const letters = 'a'.repeat(9_000_000);

  it.each([
    ['an escaped quote held by the text', `key=\\"${letters}`],
    ['a double quote', `key="${letters}`],
    ['a single quote', `key='${letters}`],
    ['backslashes after a quote', `key="${'\\'.repeat(5_000_000)}`],
    [
      'escaped pairs after an escaped quote',
      `key=\\"${'\\x'.repeat(2_500_000)}`,
    ],
    ['a long token', `ghp_${letters}`],
    ['a long bearer value', `Bearer ${letters}`],
    ['a long unquoted value', `key=${letters}`],
  ])('after %s does not throw and is not sent', (_case, content) => {
    const output = masked({ content });
    expect(output.length).toBeLessThan(100);
    expect(output).toContain('[secret]');
  });
});
