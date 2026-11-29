import { describe, expect, it } from 'vitest';
import { maskSecrets } from './mask-secrets.ts';

const GITHUB_TOKEN = `ghp_${'a1B2'.repeat(9)}`;
const PEM = [
  '-----BEGIN RSA PRIVATE KEY-----',
  'MIIBOgIBAAJBAKj34GkxFhD90vcNLYLInFEX6Ppy1tPf9Cnzj4p4WGeKLs1Pt8Qu',
  '-----END RSA PRIVATE KEY-----',
].join('\n');

describe('maskSecrets', () => {
  it.each([
    [
      `git clone https://${GITHUB_TOKEN}@github.com/acme/app`,
      'git clone https://[secret]@github.com/acme/app',
    ],
    [`echo ${GITHUB_TOKEN}`, 'echo [secret]'],
    [
      'curl -H "Authorization: Bearer abc.def-123" https://api.test',
      'curl -H "Authorization: Bearer [secret]" https://api.test',
    ],
    ['authorization: basic dXNlcjpwYXNz', 'authorization: basic [secret]'],
    ['psql https://user:pass@db.test/app', 'psql https://[secret]@db.test/app'],
    ['psql https://u:p@ss@db.test/app', 'psql https://[secret]@db.test/app'],
    [
      'curl -s -u admin:hunter2 https://api.test',
      'curl -s -u [secret] https://api.test',
    ],
    ['DB_PASSWORD="a b" pnpm migrate', 'DB_PASSWORD="[secret]" pnpm migrate'],
    ["DB_PASSWORD='a b' pnpm migrate", "DB_PASSWORD='[secret]' pnpm migrate"],
    ['{"apiKey":"v","name":"app"}', '{"apiKey":"[secret]","name":"app"}'],
    ['{"apiKey": "v"}', '{"apiKey": "[secret]"}'],
    ['API_TOKEN=abc123 pnpm deploy', 'API_TOKEN=[secret] pnpm deploy'],
    ['client_secret: s3cr3t', 'client_secret: [secret]'],
    ['deploy --api-key abc --env prod', 'deploy --api-key [secret] --env prod'],
    ['deploy --password=abc&x=1', 'deploy --password=[secret]&x=1'],
    ['mysql_passwd = abc;', 'mysql_passwd = [secret];'],
    ['{"key":"v"}', '{"key":"[secret]"}'],
    [
      '{"content":"{\\n  \\"apiKey\\": \\"abc def\\",\\n  \\"token\\":\\"xyz\\"\\n}"}',
      '{"content":"{\\n  \\"apiKey\\": \\"[secret]\\",\\n  \\"token\\":\\"[secret]\\"\\n}"}',
    ],
    [
      '{"content":"{\\"name\\": \\"app\\"}"}',
      '{"content":"{\\"name\\": \\"app\\"}"}',
    ],
    [
      'curl -u "admin:hunter two" https://api.test',
      'curl -u "[secret]" https://api.test',
    ],
    [
      "curl -u 'admin:hunter2' https://api.test",
      "curl -u '[secret]' https://api.test",
    ],
    [
      'curl --user admin:hunter2 https://api.test',
      'curl --user [secret] https://api.test',
    ],
    [
      'curl --user=admin:hunter2 https://api.test',
      'curl --user=[secret] https://api.test',
    ],
    [
      'curl --user "admin:hunter2" https://api.test',
      'curl --user "[secret]" https://api.test',
    ],
    [
      "curl --user='admin:hunter2' https://api.test",
      "curl --user='[secret]' https://api.test",
    ],
    ['{"cmd":"API_KEY=\\"abc def\\""}', '{"cmd":"API_KEY=\\"[secret]\\""}'],
    ['{"password":"a\\"b c"}', '{"password":"[secret]"}'],
    ['{"cmd":"API_KEY=\\"$KEY\\""}', '{"cmd":"API_KEY=\\"$KEY\\""}'],
    ['primaryKey: 42, sortKey: 7', 'primaryKey: [secret], sortKey: [secret]'],
    [`aws AKIA${'ABCDEFGHIJ012345'}`, 'aws [secret]'],
    [
      `sk-ant-${'x'.repeat(30)} and xoxb-${'1'.repeat(24)}`,
      '[secret] and [secret]',
    ],
    [`glpat-${'z'.repeat(20)}`, '[secret]'],
    [
      'PASSWORD="unterminated value\nnext line',
      'PASSWORD="[secret]"\nnext line',
    ],
  ])('masks %j', (text, masked) => {
    expect(maskSecrets(text)).toBe(masked);
  });

  it('masks a PEM private key block, and one without its end line', () => {
    expect(maskSecrets(`before\n${PEM}\nafter`)).toBe(
      'before\n[secret]\nafter',
    );
    expect(
      maskSecrets(`before\n${PEM.split('\n').slice(0, 2).join('\n')}`),
    ).toBe('before\n[secret]');
  });

  it.each([
    'export GITHUB_TOKEN=$TOKEN',
    'deploy --token ${DEPLOY_TOKEN}',
    'risk-assessment-for-the-new-feature',
    'API_KEY=',
    'API_KEY="" pnpm start',
    'API_KEY=[secret]',
    'API_KEY="[secret]"',
    'task-runner sk-short',
    'git push -u origin main',
    'name: app',
  ])('keeps %j', (text) => {
    expect(maskSecrets(text)).toBe(text);
  });

  it('masks a token inside an assignment once', () => {
    expect(maskSecrets(`GITHUB_TOKEN=${GITHUB_TOKEN} gh pr list`)).toBe(
      'GITHUB_TOKEN=[secret] gh pr list',
    );
  });

  it.each([
    ['plain text', 'word '.repeat(1_000_000)],
    ['a long word', 'a'.repeat(5_000_000)],
    ['repeated prefixes', 'sk-'.repeat(1_700_000)],
    ['repeated names', 'passwdkey'.repeat(560_000)],
    ['repeated assignments', 'k=v '.repeat(1_250_000)],
    ['repeated schemes', 'a://b:c'.repeat(700_000)],
    ['repeated PEM heads', '-----BEGIN PRIVATE KEY-----'.repeat(180_000)],
    ['repeated flags', '--a'.repeat(1_700_000)],
    ['repeated secret flags', '--key'.repeat(1_000_000)],
    ['repeated at signs in a URL', `a://u:${'@'.repeat(5_000_000)}`],
    ['repeated escaped quotes', 'A_KEY=\\"'.repeat(625_000)],
    ['an unclosed escaped quote', `A_KEY=\\"${'x'.repeat(5_000_000)}`],
    ['repeated escaped names', '\\"api_key\\":'.repeat(380_000)],
    ['repeated curl users', `curl${' -u "a:b'.repeat(625_000)}`],
    ['an unclosed quote', `TOKEN="${'x'.repeat(5_000_000)}`],
  ])('masks an output of about 5 MB of %s in linear time', (_case, text) => {
    const started = performance.now();
    maskSecrets(text);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
