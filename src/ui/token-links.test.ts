import { describe, expect, it } from 'vitest';
import {
  CLASSIC_HINT,
  CREATE_ON_GITHUB,
  CREATE_ON_GITLAB,
  GITLAB_HINT,
  defaultTokenLink,
  projectTokenLink,
} from './token-links.ts';

describe('defaultTokenLink', () => {
  it('asks github.com for a classic token with the repo scope', () => {
    expect(defaultTokenLink('github.com')).toEqual({
      label: CREATE_ON_GITHUB,
      href: 'https://github.com/settings/tokens/new?scopes=repo&description=FactoryDeck',
      hint: CLASSIC_HINT,
    });
  });

  it('asks gitlab.com for a token with the api scope', () => {
    expect(defaultTokenLink('gitlab.com')).toEqual({
      label: CREATE_ON_GITLAB,
      href: 'https://gitlab.com/-/user_settings/personal_access_tokens?name=FactoryDeck&scopes=api',
      hint: GITLAB_HINT,
    });
  });
});

describe('projectTokenLink', () => {
  it('asks github.com for a fine-grained token of the owner', () => {
    expect(projectTokenLink('github.com/acme/widgets', 'github')).toEqual({
      label: CREATE_ON_GITHUB,
      href: 'https://github.com/settings/personal-access-tokens/new?name=FactoryDeck%20acme&description=Used%20by%20FactoryDeck&target_name=acme&expires_in=366&contents=write&issues=write&pull_requests=write&metadata=read',
      hint: 'Fine-grained token for acme: Contents, Issues and Pull requests read and write, Metadata read. Give it access to this repository.',
    });
  });

  it('cuts the name to GitHub’s 40 characters, not the owner', () => {
    const owner = 'a-very-long-organisation-name-for-tests';
    const link = projectTokenLink(`github.com/${owner}/repo`, 'github');
    const url = new URL(link?.href ?? '');
    expect(url.searchParams.get('name')).toBe(
      `FactoryDeck ${owner}`.slice(0, 40),
    );
    expect(url.searchParams.get('name')).toHaveLength(40);
    expect(url.searchParams.get('target_name')).toBe(owner);
  });

  it('asks a GitHub Enterprise host for a classic token', () => {
    expect(projectTokenLink('git.example.com/team/app', 'github')).toEqual({
      label: CREATE_ON_GITHUB,
      href: 'https://git.example.com/settings/tokens/new?scopes=repo&description=FactoryDeck',
      hint: CLASSIC_HINT,
    });
  });

  it('asks gitlab.com for a token with the api scope', () => {
    expect(projectTokenLink('gitlab.com/group/sub/app', 'gitlab')?.href).toBe(
      'https://gitlab.com/-/user_settings/personal_access_tokens?name=FactoryDeck&scopes=api',
    );
  });

  it('asks a self-hosted GitLab on its own host', () => {
    expect(projectTokenLink('git.example.org/group/app', 'gitlab')).toEqual({
      label: CREATE_ON_GITLAB,
      href: 'https://git.example.org/-/user_settings/personal_access_tokens?name=FactoryDeck&scopes=api',
      hint: GITLAB_HINT,
    });
  });

  it('links to an SSH alias host as it is', () => {
    expect(projectTokenLink('github.com-work/acme/app', 'github')?.href).toBe(
      'https://github.com-work/settings/tokens/new?scopes=repo&description=FactoryDeck',
    );
  });

  it('gives no link while the git host is unknown', () => {
    expect(projectTokenLink('git.example.com/team/app', undefined)).toBe(
      undefined,
    );
  });
});
