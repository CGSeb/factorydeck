import { describe, expect, it, vi } from 'vitest';
import { maskSecrets } from './mask-secrets.ts';
import {
  LINEAR_TIME_LIMIT_MS,
  LINEAR_TIME_TEST_TIMEOUT_MS,
} from '../test/linear-time.ts';

vi.setConfig({ testTimeout: LINEAR_TIME_TEST_TIMEOUT_MS });

describe('a secret value made of several quoted pieces', () => {
  it.each([
    [`API_KEY='fake-a'\\''fake-b' ls`, `API_KEY='[secret]' ls`],
    [`API_KEY='fake-a'"'"'fake-b' ls`, `API_KEY='[secret]' ls`],
    [`API_KEY='fake-a''fake-b' ls`, `API_KEY='[secret]' ls`],
    [`API_KEY="fake-a""fake b" ls`, `API_KEY="[secret]" ls`],
    [`API_KEY="fake-a"'fake b' ls`, `API_KEY="[secret]" ls`],
    [`API_KEY="fake-a"fake-b ls`, `API_KEY="[secret]" ls`],
    [`API_KEY="$KEY"fake-b ls`, `API_KEY="[secret]" ls`],
    [`API_KEY=fake-a"fake b" ls`, `API_KEY=[secret] ls`],
    [`API_KEY=$'fake-b' ls`, `API_KEY=[secret] ls`],
    [`deploy --token 'fake-a'\\''fake-b' x`, `deploy --token '[secret]' x`],
    [`API_KEY=\\"fake-a\\"fake-b ls`, `API_KEY=\\"[secret]\\" ls`],
  ])('is masked whole in %j', (text, expected) => {
    expect(maskSecrets(text)).toBe(expected);
  });

  it.each([
    `bash -lc 'export API_KEY='"'"'fake-b'"'"' && ls'`,
    `API_KEY='"'"'fake-b'"'"'`,
  ])('is not shown in %j', (text) => {
    expect(maskSecrets(text)).not.toContain('fake');
  });
});

describe('what follows a secret value', () => {
  it.each([
    [`sh -c "API_KEY='fake'" && echo "done"`],
    [`sh -c 'API_KEY="fake"' && echo 'done'`],
    [`sh -c "API_KEY=fake" "$HOME" "app"`],
    [`echo "API_KEY='fake'","name"`],
    [`{"cmd":"API_KEY='fake'","name":"app"}`],
    [`{"cmd":"API_KEY=fake","name":"app"}`],
    [`{"API_KEY='fake'":"app"}`],
    [`f(key='fake', name='app')`],
    [`<a key="fake">app</a>`],
    [`sh -c "sh -c \\"API_KEY='fake'\\" app" "app"`],
    [`API_KEY='fake' 'app'`],
  ])('is kept in %j', (text) => {
    expect(maskSecrets(text)).toBe(text.replace('fake', '[secret]'));
  });
});

describe('a secret that follows a broken quote', () => {
  it.each([
    `API_KEY=fake-a"b --token "fake-b"`,
    `API_KEY='fake-a'" --token 'fake-b'`,
    `curl -u --user ada:fake-b x`,
    `curl -u  -u ada:fake-b x`,
  ])('is masked too in %j', (text) => {
    expect(maskSecrets(text)).not.toContain('fake-b');
  });
});

describe('a secret between nested quotes', () => {
  it.each([
    [
      `ssh h "curl -u \\"ada:fake b\\" https://api.test"`,
      `ssh h "curl -u \\"[secret]\\" https://api.test"`,
    ],
    [
      `ssh h "curl --user=\\'ada:fake\\' x"`,
      `ssh h "curl --user=\\'[secret]\\' x"`,
    ],
    [
      `sh -c "ssh h \\"curl -u \\\\\\"ada:fake\\\\\\" x\\""`,
      `sh -c "ssh h \\"curl -u \\\\\\"[secret]\\\\\\" x\\""`,
    ],
    [
      `sh -c "ssh h \\"API_KEY=\\\\\\"fake b\\\\\\" x\\""`,
      `sh -c "ssh h \\"API_KEY=\\\\\\"[secret]\\\\\\" x\\""`,
    ],
  ])('is masked in %j', (text, expected) => {
    expect(maskSecrets(text)).toBe(expected);
  });
});

describe('curl credentials made of several quoted pieces', () => {
  it.each([
    [`curl -u 'ada:fake-a'\\''fake-b' x`, `curl -u '[secret]' x`],
    [`curl -u "ada:fake-a\\"fake-b" x`, `curl -u "[secret]" x`],
    [`curl -u ada:"fake b" x`, `curl -u [secret] x`],
    [`curl -u "ada":fake-b x`, `curl -u "[secret]" x`],
    [`curl -u "ada:fake-b`, `curl -u "[secret]"`],
  ])('are masked whole in %j', (text, expected) => {
    expect(maskSecrets(text)).toBe(expected);
  });

  it.each([
    'curl -u ada https://api.test',
    'curl -u "ada" "https://api.test"',
    'curl -u ada: https://api.test',
    'ssh h "curl -u \\"ada\\" https://api.test"',
  ])('are kept without a password in %j', (text) => {
    expect(maskSecrets(text)).toBe(text);
  });
});

describe('the search for the end of a secret value', () => {
  it.each([
    ['quoted pieces', `KEY=${"'a'\\''b'".repeat(600_000)}`],
    ['empty pieces', `KEY=${"''".repeat(2_500_000)}`],
    ['escaped quotes after values', ' K_KEY=a\\"b'.repeat(450_000)],
    ['alternate quotes', ` KEY=a"b KEY=a'c`.repeat(330_000)],
    ['values before an unclosed quote', ` KEY='a'"b`.repeat(450_000)],
    ['deeper quotes', ' KEY=\\\\\\"a'.repeat(450_000)],
    [
      'quotes ever deeper',
      ` KEY=\\\\\\"a${' KEY=\\\\\\\\\\"a'.repeat(350_000)}`,
    ],
    ['curl users in nested quotes', `curl${' -u \\"a:b'.repeat(450_000)}`],
    ['curl users without a colon', `curl${' -u \\"a'.repeat(550_000)}`],
    ['plain curl users without a colon', `curl${' -u a'.repeat(900_000)}`],
  ])('takes linear time among about 5 MB of %s', (_case, text) => {
    const started = performance.now();
    maskSecrets(text);
    // real-time-ok: a regression to quadratic time is only visible as elapsed time; the limit sits far above the linear run
    expect(performance.now() - started).toBeLessThan(LINEAR_TIME_LIMIT_MS);
  });
});
