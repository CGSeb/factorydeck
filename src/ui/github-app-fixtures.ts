import type {
  AppInstallation,
  ForgetGithubApp,
  ForgetGithubAppOutcome,
  GithubApp,
  GithubAppRead,
  LoadGithubApp,
  ManifestOutcome,
  StartGithubApp,
} from './github-app-api.ts';

export const someInstallation: AppInstallation = {
  id: 11,
  account: 'example-org',
  accountType: 'Organization',
  repositorySelection: 'selected',
  settingsUrl:
    'https://github.com/organizations/example-org/settings/installations/11',
};

export const otherInstallation: AppInstallation = {
  id: 12,
  account: 'ada-example',
  accountType: 'User',
  repositorySelection: 'all',
  settingsUrl: 'https://github.com/settings/installations/12',
};

export const someApp: GithubApp = {
  appId: 4242,
  slug: 'factorydeck-example-test-a1b2',
  name: 'FactoryDeck example.test a1b2',
  owner: { login: 'example-org', type: 'Organization' },
  htmlUrl: 'https://github.com/apps/factorydeck-example-test-a1b2',
  installUrl:
    'https://github.com/apps/factorydeck-example-test-a1b2/installations/new',
  createdAt: '2026-02-03T10:00:00Z',
  createdBy: { name: 'Ada' },
  installations: [someInstallation],
  installationsError: null,
};

export const appWithTwo: GithubApp = {
  ...someApp,
  installations: [someInstallation, otherInstallation],
};

export const appNotInstalled: GithubApp = { ...someApp, installations: [] };

export const appInstallationsFailed: GithubApp = {
  ...someApp,
  createdBy: null,
  installations: null,
  installationsError: "GitHub refused the app's credentials: connect it again",
};

export function appRead(
  app: GithubApp | null,
  secretKey = true,
  refreshSeconds = 3600,
): GithubAppRead {
  return { status: 'ok', refreshSeconds, secretKey, app };
}

export const unreachableRead: GithubAppRead = {
  status: 'unreachable',
  refreshSeconds: 3600,
};

export function appLoaderOf(read: GithubAppRead | undefined): LoadGithubApp {
  return () => Promise.resolve(read);
}

export function pendingAppLoad(): LoadGithubApp {
  return () => new Promise<undefined>(() => undefined);
}

export const MANIFEST_ACTION =
  'https://github.com/settings/apps/new?state=example-state';
export const MANIFEST_TEXT = '{"name":"FactoryDeck example.test a1b2"}';

export const READY_MANIFEST: ManifestOutcome = {
  status: 'ready',
  action: MANIFEST_ACTION,
  manifest: MANIFEST_TEXT,
};

export function starterOf(outcome: ManifestOutcome): StartGithubApp {
  return () => Promise.resolve(outcome);
}

export function pendingStart(): StartGithubApp {
  return () => new Promise<ManifestOutcome>(() => undefined);
}

export function forgetterOf(outcome: ForgetGithubAppOutcome): ForgetGithubApp {
  return () => Promise.resolve(outcome);
}

export function pendingForget(): ForgetGithubApp {
  return () => new Promise<ForgetGithubAppOutcome>(() => undefined);
}

export function forgettingStore(): {
  loadGithubApp: LoadGithubApp;
  forgetGithubApp: ForgetGithubApp;
  reset: () => void;
} {
  let forgotten = false;
  return {
    loadGithubApp: () => Promise.resolve(appRead(forgotten ? null : someApp)),
    forgetGithubApp: () => {
      forgotten = true;
      return Promise.resolve({ status: 'removed' });
    },
    reset: () => {
      forgotten = false;
    },
  };
}
