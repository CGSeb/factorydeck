import { NO_SECRET_KEY } from '../team/git-host-kind.ts';
import {
  DATABASE_UNREACHABLE,
  OFFLINE,
  defaultFetch,
  errorOf,
  failed,
  fetchAdminView,
  isRecord,
  send,
  unreachableOf,
} from './api-client.ts';

export const GITHUB_APP_URL = '/api/admin/github-app';
export const GITHUB_APP_MANIFEST_URL = `${GITHUB_APP_URL}/manifest`;

export interface AppInstallation {
  id: number;
  account: string | null;
  accountType: string;
  repositorySelection: 'all' | 'selected';
  settingsUrl: string;
}

export interface GithubApp {
  appId: number;
  slug: string;
  name: string;
  owner: { login: string; type: string };
  htmlUrl: string;
  installUrl: string;
  createdAt: string;
  createdBy: { name: string } | null;
  installations: AppInstallation[] | null;
  installationsError: string | null;
}

export type GithubAppRead =
  | {
      status: 'ok';
      refreshSeconds: number;
      secretKey: boolean;
      app: GithubApp | null;
    }
  | { status: 'unreachable'; refreshSeconds: number };

export type LoadGithubApp = () => Promise<GithubAppRead | undefined>;

export type ManifestOutcome =
  | { status: 'ready'; action: string; manifest: string }
  | { status: 'invalid'; message: string }
  | { status: 'exists' }
  | { status: 'no-key' }
  | { status: 'failed'; message: string };

export type StartGithubApp = (owner: string) => Promise<ManifestOutcome>;

export type ForgetGithubAppOutcome =
  { status: 'removed' } | { status: 'failed'; message: string };

export type ForgetGithubApp = () => Promise<ForgetGithubAppOutcome>;

export interface GithubAppSources {
  loadGithubApp: LoadGithubApp;
  startGithubApp: StartGithubApp;
  forgetGithubApp: ForgetGithubApp;
}

export type MaybeGithubAppSources = {
  [K in keyof GithubAppSources]?: GithubAppSources[K] | undefined;
};

function isText(value: unknown): value is string {
  return typeof value === 'string';
}

function isInstallation(value: unknown): value is AppInstallation {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    (value['account'] === null || isText(value['account'])) &&
    isText(value['accountType']) &&
    (value['repositorySelection'] === 'all' ||
      value['repositorySelection'] === 'selected') &&
    isText(value['settingsUrl'])
  );
}

function isOwner(value: unknown): value is GithubApp['owner'] {
  return isRecord(value) && isText(value['login']) && isText(value['type']);
}

function isCreatedBy(value: unknown): value is GithubApp['createdBy'] {
  return value === null || (isRecord(value) && isText(value['name']));
}

function isInstallations(value: unknown): value is GithubApp['installations'] {
  return (
    value === null || (Array.isArray(value) && value.every(isInstallation))
  );
}

export function isGithubApp(value: unknown): value is GithubApp {
  return (
    isRecord(value) &&
    typeof value['appId'] === 'number' &&
    isText(value['slug']) &&
    isText(value['name']) &&
    isOwner(value['owner']) &&
    isText(value['htmlUrl']) &&
    isText(value['installUrl']) &&
    isText(value['createdAt']) &&
    isCreatedBy(value['createdBy']) &&
    isInstallations(value['installations']) &&
    (value['installationsError'] === null ||
      isText(value['installationsError']))
  );
}

function okRead(
  body: Record<string, unknown>,
  refreshSeconds: number,
): GithubAppRead | undefined {
  const app = body['app'];
  if (body['status'] !== 'ok' || (app !== null && !isGithubApp(app))) {
    return undefined;
  }
  return {
    status: 'ok',
    refreshSeconds,
    secretKey: body['secretKey'] === true,
    app,
  };
}

export function githubAppLoader(
  fetchImpl: typeof fetch = defaultFetch,
): LoadGithubApp {
  return () => fetchAdminView(fetchImpl, GITHUB_APP_URL, okRead);
}

function manifestRefusal(status: number, body: unknown): ManifestOutcome {
  const message = errorOf(body);
  if (status === 400 && message !== undefined) {
    return { status: 'invalid', message };
  }
  if (status === 409) return { status: 'exists' };
  if (status === 503) {
    return message === NO_SECRET_KEY
      ? { status: 'no-key' }
      : failed(DATABASE_UNREACHABLE);
  }
  return failed();
}

export function githubAppStarter(
  fetchImpl: typeof fetch = defaultFetch,
): StartGithubApp {
  return async (owner) => {
    const reply = await send(fetchImpl, GITHUB_APP_MANIFEST_URL, {
      method: 'POST',
      json: { owner },
    });
    if (reply === OFFLINE) return failed();
    const { body } = reply;
    if (reply.status !== 200) return manifestRefusal(reply.status, body);
    const action = isRecord(body) ? body['action'] : undefined;
    const manifest = isRecord(body) ? body['manifest'] : undefined;
    if (!isText(action) || !isText(manifest) || action === '') return failed();
    return { status: 'ready', action, manifest };
  };
}

export function githubAppForgetter(
  fetchImpl: typeof fetch = defaultFetch,
): ForgetGithubApp {
  return async () => {
    const reply = await send(fetchImpl, GITHUB_APP_URL, { method: 'DELETE' });
    if (reply === OFFLINE) return failed();
    if (reply.status === 204) return { status: 'removed' };
    return failed(unreachableOf(reply.status));
  };
}

export function postManifest(action: string, manifest: string): void {
  const form = document.createElement('form');
  form.method = 'post';
  form.action = action;
  form.hidden = true;
  const field = document.createElement('input');
  field.type = 'hidden';
  field.name = 'manifest';
  field.value = manifest;
  form.append(field);
  document.body.append(form);
  form.submit();
  form.remove();
}

export function githubAppSources(
  fetchImpl: typeof fetch = defaultFetch,
): GithubAppSources {
  return {
    loadGithubApp: githubAppLoader(fetchImpl),
    startGithubApp: githubAppStarter(fetchImpl),
    forgetGithubApp: githubAppForgetter(fetchImpl),
  };
}
