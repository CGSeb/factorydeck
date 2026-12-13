import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import type { AppInstallation } from './github-app-api.ts';

export const GITHUB_APP = 'GitHub App';
export const GITHUB_APP_ID = 'github-app';
export const GITHUB_APP_PARAM = 'githubApp';
export const GITHUB_APP_HREF = `/projects#${GITHUB_APP_ID}`;
export const GITHUB_APP_HINT =
  'Lets FactoryDeck read and write the github.com repositories you choose, as its own bot, without a personal token.';
export const APP_LOADING = 'Loading…';
export const APP_NO_KEY =
  'Set FACTORYDECK_SECRET_KEY on the server to connect a GitHub App.';
export const ORGANIZATION = 'Organization';
export const ORGANIZATION_HINT =
  'Leave empty to create it on your personal account.';
export const CREATE_APP = 'Create GitHub App';
export const PREPARING = 'Preparing…';
export const INSTALLED_ON = 'Installed on';
export const NOT_INSTALLED = 'Not installed yet';
export const UNKNOWN_ACCOUNT = 'Unknown account';
export const INSTALL_ON_GITHUB = 'Install on GitHub';
export const FORGET_APP = 'Forget app';
export const FORGETTING = 'Forgetting…';
export const FORGET_TEXT =
  'Projects that use it go back to the default token of github.com, or stop updating without one. The app stays on GitHub: delete it there too.';

export function forgetQuestion(name: string): string {
  return `Forget the GitHub App ${name}?`;
}

export function ownedBy(login: string): string {
  return ` · owned by ${login}`;
}

export function installationLine({
  repositorySelection,
}: AppInstallation): string {
  return repositorySelection === 'all'
    ? ' · All repositories'
    : ' · Selected repositories';
}

export type ReturnTone = 'success' | 'error';

export type ReturnState = 'no-key' | 'unreachable';

export interface ReturnLine {
  text: string;
  tone: ReturnTone;
  sameAs?: ReturnState;
}

const RETURN_LINES: Readonly<Record<string, ReturnLine>> = {
  created: {
    text: 'GitHub App created. Install it on the repositories FactoryDeck should use.',
    tone: 'success',
  },
  expired: {
    text: 'The GitHub App was not saved: the link expired. Create it again.',
    tone: 'error',
  },
  exists: {
    text: 'A GitHub App is already connected. The new one was not saved: delete it on GitHub.',
    tone: 'error',
  },
  refused: {
    text: 'GitHub refused to hand over the new app. Create it again.',
    tone: 'error',
  },
  unreachable: {
    text: 'Could not reach github.com. Create it again.',
    tone: 'error',
  },
  'no-secret-key': { text: APP_NO_KEY, tone: 'error', sameAs: 'no-key' },
  database: {
    text: UNREACHABLE_MESSAGE,
    tone: 'error',
    sameAs: 'unreachable',
  },
};

export function returnLineOf(
  result: string | undefined,
): ReturnLine | undefined {
  if (result === undefined || !Object.hasOwn(RETURN_LINES, result)) {
    return undefined;
  }
  return RETURN_LINES[result];
}
