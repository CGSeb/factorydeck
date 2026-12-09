import { describe, expect, it } from 'vitest';
import { setup } from './runner-setup/setup.ts';
import { readState } from './runner-setup/state.ts';
import { OK, failed, setupTest } from './runner-setup-fixture.ts';

const t = setupTest();

function gitCalls(): string[] {
  return t.calls.filter(
    (call) =>
      call.startsWith('git config') ||
      call.startsWith('gh ') ||
      call.startsWith('glab '),
  );
}

const GITHUB_USER = JSON.stringify({ id: 42, login: 'octo', name: 'Octo Cat' });

describe('the runner setup: git host', () => {
  it('sets git up for GH_HOST with gh, and reads the identity from the GitHub account', async () => {
    t.env['GH_TOKEN'] = 'ghp_example';
    t.reply('gh api user', { ...OK, stdout: GITHUB_USER });
    await setup([], t.context());
    expect(gitCalls()).toEqual([
      'gh auth setup-git --hostname github.com',
      'gh api user --hostname github.com',
      'git config --global user.name Octo Cat',
      'git config --global user.email 42+octo@users.noreply.github.com',
    ]);
    expect(t.out.at(-1)).toContain('· git host github.com ·');
  });

  it('uses the login without a name, on another GitHub host', async () => {
    t.env['GH_TOKEN'] = 'ghp_example';
    t.env['GH_HOST'] = 'ghe.example.test';
    t.reply('gh api user', {
      ...OK,
      stdout: JSON.stringify({ id: 7, login: 'ada', name: null }),
    });
    await setup([], t.context());
    expect(gitCalls()).toContain('git config --global user.name ada');
    expect(gitCalls()).toContain(
      'git config --global user.email 7+ada@users.noreply.ghe.example.test',
    );
  });

  it('sets the glab credential helper for GITLAB_HOST, and reads the GitLab account when there is no GitHub token', async () => {
    t.env['GITLAB_TOKEN'] = 'glpat-example';
    t.env['GITLAB_HOST'] = 'gitlab.example.test';
    t.reply('glab api user', {
      ...OK,
      stdout: JSON.stringify({ id: 9, username: 'grace', name: 'Grace H' }),
    });
    await setup([], t.context());
    expect(gitCalls()).toEqual([
      'git config --global --replace-all credential.https://gitlab.example.test.helper ',
      'git config --global --add credential.https://gitlab.example.test.helper !glab auth git-credential',
      'glab api user --hostname gitlab.example.test',
      'git config --global user.name Grace H',
      'git config --global user.email 9-grace@users.noreply.gitlab.example.test',
    ]);
  });

  it('defaults GITLAB_HOST to gitlab.com and lists both hosts, the GitHub account first', async () => {
    t.env['GH_TOKEN'] = 'ghp_example';
    t.env['GITLAB_TOKEN'] = 'glpat-example';
    t.reply('gh api user', { ...OK, stdout: GITHUB_USER });
    await setup([], t.context());
    expect(gitCalls()).toContain(
      'git config --global --add credential.https://gitlab.com.helper !glab auth git-credential',
    );
    expect(gitCalls()).not.toContain('glab api user --hostname gitlab.com');
    expect(t.out.at(-1)).toContain('· git host github.com, gitlab.com ·');
  });

  it('warns without a token, sets no identity, and goes on', async () => {
    t.env['GH_TOKEN'] = '  ';
    const result = await setup([], t.context());
    expect(result.code).toBe(0);
    expect(t.out[0]).toBe('No git host token: jobs cannot clone or push.');
    expect(gitCalls()).toEqual([]);
    expect(t.out.at(-1)).toContain('· git host none ·');
  });

  it('uses GIT_USER_NAME and GIT_USER_EMAIL each on its own, the account filling the rest', async () => {
    t.env['GH_TOKEN'] = 'ghp_example';
    t.env['GIT_USER_EMAIL'] = 'bot@example.test';
    t.reply('gh api user', { ...OK, stdout: GITHUB_USER });
    await setup([], t.context());
    expect(gitCalls().slice(-2)).toEqual([
      'git config --global user.name Octo Cat',
      'git config --global user.email bot@example.test',
    ]);
    t.calls = [];
    t.env['GIT_USER_NAME'] = 'Factory Bot';
    await setup([], t.context());
    expect(gitCalls()).not.toContain('gh api user --hostname github.com');
    expect(gitCalls()).toContain('git config --global user.name Factory Bot');
  });

  it('goes on without the account part of the identity when the account cannot be read', async () => {
    t.env['GH_TOKEN'] = 'ghp_example_token_value';
    t.env['GIT_USER_NAME'] = 'Factory Bot';
    t.reply(
      'gh api user',
      failed('HTTP 401: Bad credentials for ghp_example_token_value'),
    );
    const result = await setup([], t.context());
    expect(result.code).toBe(0);
    expect(t.out).toContain(
      'Could not read the git host account: HTTP 401: Bad credentials for [secret]',
    );
    expect(gitCalls()).toContain('git config --global user.name Factory Bot');
    expect(gitCalls().some((call) => call.includes('user.email'))).toBe(false);
  });

  it('masks the Linear API key in its error lines', async () => {
    t.env['GH_TOKEN'] = 'ghp_example_token_value';
    t.env['LINEAR_API_KEY'] = ' lin_api_example_value ';
    t.env['GIT_USER_NAME'] = 'Factory Bot';
    t.reply('gh api user', failed('HTTP 401: saw lin_api_example_value'));
    await setup([], t.context());
    expect(t.out).toContain(
      'Could not read the git host account: HTTP 401: saw [secret]',
    );
  });

  it('masks the Jira API token in its error lines, not the Jira email', async () => {
    t.env['GH_TOKEN'] = 'ghp_example_token_value';
    t.env['JIRA_EMAIL'] = 'bot@example.test';
    t.env['JIRA_API_TOKEN'] = ' atlassian_example_value ';
    t.env['GIT_USER_NAME'] = 'Factory Bot';
    t.reply(
      'gh api user',
      failed('HTTP 401: saw atlassian_example_value for bot@example.test'),
    );
    await setup([], t.context());
    expect(t.out).toContain(
      'Could not read the git host account: HTTP 401: saw [secret] for bot@example.test',
    );
  });

  it('counts a host that does not answer in time as a failure', async () => {
    t.env['GH_TOKEN'] = 'ghp_example';
    let timeout: number | undefined;
    t.reply('gh api user', (_args, options) => {
      timeout = options.timeoutMs;
      return { failure: 'timed out after 60 seconds' };
    });
    await setup([], t.context());
    expect(timeout).toBe(60_000);
    expect(t.out).toContain(
      'Could not read the git host account: timed out after 60 seconds',
    );
  });

  it('removes at the next start what a removed variable had set', async () => {
    t.env['GH_TOKEN'] = 'ghp_example';
    t.env['GITLAB_TOKEN'] = 'glpat-example';
    t.env['GIT_USER_NAME'] = 'Factory Bot';
    t.env['GIT_USER_EMAIL'] = 'bot@example.test';
    await setup([], t.context());
    expect((await readState(t.home)).credentialHelpers).toEqual([
      'https://github.com',
      'https://gist.github.com',
      'https://gitlab.com',
    ]);
    t.calls = [];
    delete t.env['GITLAB_TOKEN'];
    delete t.env['GIT_USER_EMAIL'];
    t.reply('gh api user', failed('offline'));
    await setup([], t.context());
    expect(gitCalls()).toEqual([
      'git config --global --unset-all credential.https://github.com.helper',
      'git config --global --unset-all credential.https://gist.github.com.helper',
      'git config --global --unset-all credential.https://gitlab.com.helper',
      'gh auth setup-git --hostname github.com',
      'gh api user --hostname github.com',
      'git config --global user.name Factory Bot',
      'git config --global --unset-all user.email',
    ]);
  });

  it('leaves an identity set by hand when no variable or account gives one', async () => {
    await setup([], t.context());
    expect(gitCalls()).toEqual([]);
  });
});
