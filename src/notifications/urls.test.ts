import { describe, expect, it } from 'vitest';
import {
  KIND_URL_ERROR,
  URL_CREDENTIALS,
  URL_TOO_LONG,
  webhookUrl,
} from './urls.ts';

const SLACK = 'https://hooks.slack.com/services/T000/B000/abcdx9Kq';
const DISCORD = 'https://discord.com/api/webhooks/123456/tok-EN_9';

describe('webhookUrl', () => {
  it('accepts a Slack incoming webhook URL, trimmed and normalised, with its hint', () => {
    expect(webhookUrl('slack', `  ${SLACK}  `)).toEqual({
      ok: true,
      url: SLACK,
      hint: 'hooks.slack.com/…x9Kq',
    });
  });

  it.each([
    'http://hooks.slack.com/services/T/B/x',
    'https://hooks.slack.com/other/T/B/x',
    'https://hooks.slack.com:8443/services/T/B/x',
    'https://evil.example.test/services/T/B/x',
    'https://hooks.slack.com.evil.test/services/T/B/x',
    'not a url',
    '',
  ])('refuses %s for Slack', (url) => {
    expect(webhookUrl('slack', url)).toEqual({
      ok: false,
      error: KIND_URL_ERROR.slack,
    });
  });

  it.each([
    DISCORD,
    'https://discordapp.com/api/webhooks/1/a',
    'https://ptb.discord.com/api/v10/webhooks/1/a',
    'https://canary.discord.com/api/v9/webhooks/1/A-b_c',
    `${DISCORD}?wait=true`,
  ])('accepts the Discord URL %s', (url) => {
    expect(webhookUrl('discord', url).ok).toBe(true);
  });

  it.each([
    'http://discord.com/api/webhooks/1/a',
    'https://discord.gg/api/webhooks/1/a',
    'https://discord.com/api/webhooks/abc/a',
    'https://discord.com/api/webhooks/1/a.b',
    'https://discord.com/api/webhooks/1',
    'https://discord.com/api/vx/webhooks/1/a',
    'https://discord.com/api/webhooks/1/a/extra',
  ])('refuses %s for Discord', (url) => {
    expect(webhookUrl('discord', url)).toEqual({
      ok: false,
      error: KIND_URL_ERROR.discord,
    });
  });

  it('accepts any http or https host for a generic webhook, private addresses included', () => {
    expect(webhookUrl('generic', 'http://10.0.0.5:8080/in')).toEqual({
      ok: true,
      url: 'http://10.0.0.5:8080/in',
      hint: '10.0.0.5:8080/in',
    });
    expect(webhookUrl('generic', 'https://Example.TEST/a/b/c/d/e').ok).toBe(
      true,
    );
  });

  it.each([
    'ftp://example.test/in',
    'mailto:a@example.test',
    'example.test/in',
  ])('refuses %s for a generic webhook', (url) => {
    expect(webhookUrl('generic', url)).toEqual({
      ok: false,
      error: KIND_URL_ERROR.generic,
    });
  });

  it('refuses a URL that is not text, with the message of its kind', () => {
    expect(webhookUrl('generic', 42)).toEqual({
      ok: false,
      error: KIND_URL_ERROR.generic,
    });
    expect(webhookUrl('slack', null)).toEqual({
      ok: false,
      error: KIND_URL_ERROR.slack,
    });
  });

  it('refuses a user name or a password', () => {
    expect(
      webhookUrl('generic', 'https://user:secret@example.test/in'),
    ).toEqual({
      ok: false,
      error: URL_CREDENTIALS,
    });
    expect(
      webhookUrl('slack', 'https://user@hooks.slack.com/services/T/B/x'),
    ).toEqual({
      ok: false,
      error: URL_CREDENTIALS,
    });
  });

  it('refuses a normalised URL over 2000 characters, and accepts one of 2000', () => {
    const base = 'https://example.test/';
    const fits = `${base}${'a'.repeat(2000 - base.length)}`;
    expect(webhookUrl('generic', fits).ok).toBe(true);
    expect(webhookUrl('generic', `${fits}a`)).toEqual({
      ok: false,
      error: URL_TOO_LONG,
    });
    expect(webhookUrl('generic', `${base}${' '.repeat(700)}x`)).toEqual({
      ok: false,
      error: URL_TOO_LONG,
    });
  });

  it('gives a short path whole in the hint, and keeps the last 119 characters of a long hint', () => {
    expect(webhookUrl('generic', 'https://example.test')).toMatchObject({
      hint: 'example.test/',
    });
    expect(webhookUrl('generic', 'https://example.test/abc')).toMatchObject({
      hint: 'example.test/abc',
    });
    const host = `${'a'.repeat(60)}.${'b'.repeat(60)}.test`;
    const result = webhookUrl('generic', `https://${host}/path/x9Kq`);
    expect(result.ok && result.hint).toBe(`…${`${host}/…x9Kq`.slice(-119)}`);
    expect(result.ok && result.hint.length).toBe(120);
  });
});
