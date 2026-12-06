import { within } from 'storybook/test';
import type {
  DefaultToken,
  DefaultTokenHost,
  DefaultTokensView,
  LoadDefaultTokens,
  RemoveDefaultToken,
  RemoveDefaultTokenOutcome,
  SaveDefaultToken,
  SaveDefaultTokenOutcome,
} from './default-tokens-api.ts';
import { defaultTokenTitle } from './git-host-view.ts';

export const githubNone: DefaultToken = {
  host: 'github.com',
  gitHost: 'github',
  tokenSet: false,
  tokenSetAt: null,
  tokenSetBy: null,
  projects: 0,
};

export const gitlabNone: DefaultToken = {
  host: 'gitlab.com',
  gitHost: 'gitlab',
  tokenSet: false,
  tokenSetAt: null,
  tokenSetBy: null,
  projects: 0,
};

export const githubSet: DefaultToken = {
  ...githubNone,
  tokenSet: true,
  tokenSetAt: '2026-02-03T10:00:00Z',
  tokenSetBy: { name: 'Ada' },
  projects: 2,
};

export const gitlabSetAccountGone: DefaultToken = {
  ...gitlabNone,
  tokenSet: true,
  tokenSetAt: '2026-02-03T10:00:00Z',
  tokenSetBy: null,
  projects: 1,
};

export const githubSaved: DefaultToken = {
  ...githubNone,
  tokenSet: true,
  tokenSetAt: '2026-03-12T09:30:00Z',
  tokenSetBy: { name: 'Grace' },
  projects: 1,
};

export function defaultTokensView(
  tokens: DefaultToken[],
  secretKey = true,
  refreshSeconds = 3600,
): DefaultTokensView {
  return { status: 'ok', refreshSeconds, secretKey, tokens };
}

export function defaultTokensLoaderOf(
  view: DefaultTokensView | undefined,
): LoadDefaultTokens {
  return () => Promise.resolve(view);
}

export function pendingDefaultTokens(): LoadDefaultTokens {
  return () => new Promise<undefined>(() => undefined);
}

export function defaultSaverOf(
  outcome: SaveDefaultTokenOutcome,
): SaveDefaultToken {
  return () => Promise.resolve(outcome);
}

export function pendingDefaultSave(): SaveDefaultToken {
  return () => new Promise<SaveDefaultTokenOutcome>(() => undefined);
}

export function defaultRemoverOf(
  outcome: RemoveDefaultTokenOutcome,
): RemoveDefaultToken {
  return () => Promise.resolve(outcome);
}

export function pendingDefaultRemove(): RemoveDefaultToken {
  return () => new Promise<RemoveDefaultTokenOutcome>(() => undefined);
}

export async function tokenBlock(
  canvasElement: HTMLElement,
  host: DefaultTokenHost = 'github.com',
): Promise<HTMLElement> {
  return within(canvasElement).findByRole('region', {
    name: defaultTokenTitle(host === 'github.com' ? 'github' : 'gitlab', host),
  });
}

export function removingStore(): {
  loadDefaultTokens: () => Promise<DefaultTokensView>;
  removeDefaultToken: RemoveDefaultToken;
  reset: () => void;
} {
  let reads = 0;
  let removed = false;
  return {
    loadDefaultTokens: () => {
      reads += 1;
      const github = removed
        ? githubNone
        : { ...githubSet, projects: reads === 1 ? 2 : 3 };
      return Promise.resolve(defaultTokensView([github, gitlabNone]));
    },
    removeDefaultToken: () => {
      removed = true;
      return Promise.resolve({ status: 'removed' });
    },
    reset: () => {
      reads = 0;
      removed = false;
    },
  };
}
