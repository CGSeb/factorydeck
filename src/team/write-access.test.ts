import { describe, expect, it } from 'vitest';
import type { HostCliCall, HostCliResult } from './host-cli.ts';
import {
  githubWriteAccess,
  gitlabScopesAccess,
  gitlabWriteAccess,
  scopesOf,
} from './write-access.ts';

const PUBLIC = { private: false };
const PRIVATE = { private: true };

describe('githubWriteAccess', () => {
  it('reads only a classic or OAuth token', () => {
    const headers = { 'x-oauth-scopes': 'repo' };
    expect(githubWriteAccess('ghp_classic', headers, PRIVATE)).toBe('yes');
    expect(githubWriteAccess('gho_oauth', headers, PRIVATE)).toBe('yes');
    for (const token of [
      'github_pat_fine',
      'ghs_app',
      'ghu_user',
      'ghr_refresh',
      'plain',
      '',
    ]) {
      expect(githubWriteAccess(token, headers, PRIVATE)).toBe('unknown');
    }
  });

  it('answers yes when repo is listed', () => {
    expect(
      githubWriteAccess(
        'ghp_x',
        { 'x-oauth-scopes': 'read:org, repo, workflow' },
        PRIVATE,
      ),
    ).toBe('yes');
    expect(
      githubWriteAccess('ghp_x', { 'x-oauth-scopes': 'repo, public_repo' }),
    ).toBe('yes');
  });

  it('reads public_repo alone from the repository, and as unknown for a default token', () => {
    const headers = { 'x-oauth-scopes': 'public_repo' };
    expect(githubWriteAccess('ghp_x', headers, PUBLIC)).toBe('yes');
    expect(githubWriteAccess('ghp_x', headers, PRIVATE)).toBe('no');
    expect(githubWriteAccess('ghp_x', headers, {})).toBe('no');
    expect(githubWriteAccess('ghp_x', headers, 'not an object')).toBe('no');
    expect(githubWriteAccess('ghp_x', headers)).toBe('unknown');
  });

  it('answers no without repo or public_repo, an empty header included', () => {
    for (const value of ['read:org', 'read:org, gist', '', ' , ', 'repos']) {
      expect(
        githubWriteAccess('ghp_x', { 'x-oauth-scopes': value }, PUBLIC),
      ).toBe('no');
    }
  });

  it('answers unknown when the header is absent', () => {
    expect(githubWriteAccess('ghp_x', {}, PUBLIC)).toBe('unknown');
    expect(githubWriteAccess('ghp_x', undefined, PUBLIC)).toBe('unknown');
    expect(
      githubWriteAccess('ghp_x', { 'x-accepted-oauth-scopes': 'repo' }, PUBLIC),
    ).toBe('unknown');
  });

  it('matches the header name in any letter case', () => {
    for (const name of ['X-OAuth-Scopes', 'X-Oauth-Scopes', 'x-oauth-scopes']) {
      expect(githubWriteAccess('ghp_x', { [name]: 'repo' }, PRIVATE)).toBe(
        'yes',
      );
    }
    expect(scopesOf({ 'X-OAUTH-SCOPES': ' repo ,  gist ' })).toEqual([
      'repo',
      'gist',
    ]);
  });
});

describe('gitlabScopesAccess', () => {
  it('reads the scopes array', () => {
    expect(gitlabScopesAccess({ scopes: ['api'] })).toBe('yes');
    expect(gitlabScopesAccess({ scopes: ['read_api', 'api'] })).toBe('yes');
    expect(gitlabScopesAccess({ scopes: ['read_api'] })).toBe('no');
    expect(gitlabScopesAccess({ scopes: [] })).toBe('no');
  });

  it('answers unknown for a malformed body', () => {
    for (const body of [
      undefined,
      null,
      'api',
      ['api'],
      {},
      { scopes: 'api' },
      { scopes: null },
    ]) {
      expect(gitlabScopesAccess(body)).toBe('unknown');
    }
  });
});

describe('gitlabWriteAccess', () => {
  function runner(answer: HostCliResult | Error) {
    const calls: HostCliCall[] = [];
    return {
      calls,
      run: (call: HostCliCall) => {
        calls.push(call);
        return answer instanceof Error
          ? Promise.reject(answer)
          : Promise.resolve(answer);
      },
    };
  }

  it('makes one call to personal_access_tokens/self with the token', async () => {
    const { run, calls } = runner({ ok: true, value: { scopes: ['api'] } });
    await expect(
      gitlabWriteAccess(run, 'git.example.test', 'glpat-x'),
    ).resolves.toBe('yes');
    expect(calls).toEqual([
      {
        gitHost: 'gitlab',
        host: 'git.example.test',
        token: 'glpat-x',
        args: [
          'api',
          '--hostname',
          'git.example.test',
          'personal_access_tokens/self',
        ],
      },
    ]);
  });

  it('answers no for a read_api token', async () => {
    const { run } = runner({ ok: true, value: { scopes: ['read_api'] } });
    await expect(gitlabWriteAccess(run, 'gitlab.com', 't')).resolves.toBe('no');
  });

  it('answers unknown on every failure', async () => {
    for (const answer of [
      { ok: false, failure: 'unauthorized' },
      { ok: false, failure: 'forbidden' },
      { ok: false, failure: 'not-found' },
      { ok: false, failure: 'unreachable' },
      { ok: false, failure: 'missing' },
      { ok: true, value: 'not an object' },
      new Error('crashed'),
    ] as const) {
      const { run } = runner(answer);
      await expect(gitlabWriteAccess(run, 'gitlab.com', 't')).resolves.toBe(
        'unknown',
      );
    }
  });
});
