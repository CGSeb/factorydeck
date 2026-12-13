import { describe, expect, it } from 'vitest';
import {
  checkedMessage,
  readOnlyWarning,
  warningOf,
  defaultTokenHostOf,
  gitHostCell,
  readOnlyHost,
  stopUpdatingProjects,
  usedBy,
  removeTokenText,
  usesGithubApp,
} from './git-host-view.ts';

describe('gitHostCell', () => {
  it('reads the host and whether a token is set', () => {
    expect(
      gitHostCell({
        remote: 'github.com/acme/app',
        gitHost: 'github',
        tokenSet: true,
      }),
    ).toBe('GitHub · token');
    expect(
      gitHostCell({
        remote: 'git.example.test/acme/app',
        gitHost: 'gitlab',
        tokenSet: false,
      }),
    ).toBe('GitLab · no token');
  });

  it("tells a project's own token, the default token and no token apart", () => {
    const github = {
      remote: 'github.com/acme/app',
      gitHost: 'github',
    } as const;
    expect(
      gitHostCell({ ...github, tokenSet: true, tokenSource: 'project' }),
    ).toBe('GitHub · token');
    expect(
      gitHostCell({ ...github, tokenSet: false, tokenSource: 'default' }),
    ).toBe('GitHub · default token');
    expect(gitHostCell({ ...github, tokenSet: false, tokenSource: null })).toBe(
      'GitHub · no token',
    );
    expect(
      gitHostCell({
        remote: 'gitlab.com/group/app',
        gitHost: 'gitlab',
        tokenSet: false,
        tokenSource: 'default',
      }),
    ).toBe('GitLab · default token');
    expect(
      gitHostCell({
        remote: 'git.example.test/acme/app',
        gitHost: null,
        tokenSet: false,
        tokenSource: null,
      }),
    ).toBe('—');
  });

  it('shows a dash alone when the host is unknown', () => {
    expect(
      gitHostCell({
        remote: 'git.example.test/acme/app',
        gitHost: null,
        tokenSet: false,
      }),
    ).toBe('—');
  });

  it('reads the host of a project just added from its remote', () => {
    expect(gitHostCell({ remote: 'gitlab.com/acme/app' })).toBe(
      'GitLab · no token',
    );
    expect(gitHostCell({ remote: 'git.example.test/acme/app' })).toBe('—');
  });
});

describe('readOnlyHost', () => {
  it('fixes the host of github.com and gitlab.com only', () => {
    expect(readOnlyHost('github.com/acme/app')).toBe('github');
    expect(readOnlyHost('gitlab.com/group/sub/app')).toBe('gitlab');
    expect(readOnlyHost('github.example.test/acme/app')).toBeUndefined();
    expect(readOnlyHost('gitlab.com.example.test/acme/app')).toBeUndefined();
  });
});

describe('checkedMessage', () => {
  it('names the default branch', () => {
    expect(checkedMessage('trunk')).toBe(
      'Token checked: trunk has docs/agents/factory.yml.',
    );
  });
});

describe('default token wording', () => {
  it('counts the projects of a default token', () => {
    expect(usedBy(0)).toBe(' · used by 0 projects');
    expect(usedBy(1)).toBe(' · used by 1 project');
    expect(usedBy(3)).toBe(' · used by 3 projects');
    expect(stopUpdatingProjects(0)).toBe('No project uses it.');
    expect(stopUpdatingProjects(1)).toBe(
      '1 project without its own token stops updating.',
    );
    expect(stopUpdatingProjects(2)).toBe(
      '2 projects without their own token stop updating.',
    );
  });

  it('finds the default token host of a remote', () => {
    expect(defaultTokenHostOf('github.com/acme/app')).toBe('github.com');
    expect(defaultTokenHostOf('gitlab.com/group/sub/app')).toBe('gitlab.com');
    expect(defaultTokenHostOf('github.example.test/acme/app')).toBeUndefined();
  });
});

describe('warningOf', () => {
  it('warns only on no, naming the scope of the git host', () => {
    expect(warningOf('no', 'github')).toBe(
      'This token can only read: answers, merges and label cleanup will be refused. Give it the repo scope.',
    );
    expect(warningOf('no', 'gitlab')).toBe(readOnlyWarning('gitlab'));
    expect(readOnlyWarning('gitlab')).toMatch(/Give it the api scope\.$/);
    for (const writeAccess of ['yes', 'unknown', undefined, 'NO']) {
      expect(warningOf(writeAccess, 'github')).toBeUndefined();
    }
    expect(warningOf('no', null)).toBeUndefined();
  });
});

describe('the GitHub App in the git host views', () => {
  it('reads GitHub · GitHub App for a project read through the app', () => {
    expect(
      gitHostCell({
        remote: 'github.com/acme/app',
        gitHost: 'github',
        tokenSet: false,
        tokenSource: 'app',
      }),
    ).toBe('GitHub · GitHub App');
  });

  it('names the app in the removal text only on github.com while an app is stored', () => {
    expect(usesGithubApp('github.com/acme/app', true)).toBe(true);
    expect(usesGithubApp('github.com/acme/app', false)).toBe(false);
    expect(usesGithubApp('github.com/acme/app', undefined)).toBe(false);
    expect(usesGithubApp('gitlab.com/acme/app', true)).toBe(false);
    expect(usesGithubApp('git.example.test/acme/app', true)).toBe(false);
    expect(removeTokenText('github.com', true)).toBe(
      'It then uses the GitHub App if it is installed on this repository, else the default token of github.com.',
    );
    expect(removeTokenText(undefined, true)).toBe(
      'It then uses the GitHub App if it is installed on this repository, else the default token of github.com.',
    );
    expect(removeTokenText('github.com')).toBe(
      'It then uses the default token of github.com.',
    );
  });
});
