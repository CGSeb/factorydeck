import { randomBytes } from 'node:crypto';
import { lstat, mkdir, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { type GitPlace, type GitResult, git } from './git.ts';

export interface Workspace {
  project: string;
  repo: string;
}

export type Update =
  | { status: 'ok' }
  | { status: 'failed'; failure: string }
  | { status: 'stopped' };

const TEMPORARY = /^\.repo-[0-9a-f]{12}$/;
const SAFE_SLUG = /^[a-z0-9][a-z0-9._-]*$/;

export function instanceFolder(origin: string): string {
  const url = new URL(origin);
  const host = url.hostname.toLowerCase();
  return url.port === '' ? host : `${host}-${url.port}`;
}

export function workspaceOf(
  home: string,
  origin: string,
  slug: string,
): Workspace {
  const project = path.join(home, 'runner', instanceFolder(origin), slug);
  return { project, repo: path.join(project, 'repo') };
}

export function isSafeSlug(slug: string): boolean {
  return SAFE_SLUG.test(slug) && !slug.includes('..');
}

async function exists(file: string): Promise<boolean> {
  try {
    await lstat(file);
    return true;
  } catch {
    return false;
  }
}

function failedUpdate(remote: string, result: GitResult): Update {
  if (result.status === 'stopped') return result;
  if (result.status === 'ok') return { status: 'ok' };
  return {
    status: 'failed',
    failure: `Could not update ${remote}: ${result.error}`,
  };
}

async function cloneInto(
  workspace: Workspace,
  url: string,
  place: GitPlace,
): Promise<GitResult> {
  await mkdir(workspace.project, { recursive: true });
  for (const name of await readdir(workspace.project)) {
    if (TEMPORARY.test(name)) {
      await rm(path.join(workspace.project, name), {
        recursive: true,
        force: true,
      });
    }
  }
  const temporary = path.join(
    workspace.project,
    `.repo-${randomBytes(6).toString('hex')}`,
  );
  const cloned = await git(
    ['clone', '--quiet', '--', url, temporary],
    workspace.project,
    place,
  );
  if (cloned.status !== 'ok') {
    await rm(temporary, { recursive: true, force: true });
    return cloned;
  }
  await rename(temporary, workspace.repo);
  return cloned;
}

async function defaultBranch(
  repo: string,
  place: GitPlace,
): Promise<GitResult> {
  const head = await git(
    ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'],
    repo,
    place,
  );
  if (head.status !== 'ok') return head;
  const branch = head.stdout.trim().replace(/^origin\//, '');
  return { status: 'ok', stdout: branch };
}

async function steps(
  repo: string,
  url: string,
  place: GitPlace,
): Promise<GitResult> {
  for (const args of [
    ['remote', 'set-url', 'origin', url],
    ['fetch', '--quiet', '--prune', 'origin'],
    ['remote', 'set-head', 'origin', '--auto'],
  ]) {
    const result = await git(args, repo, place);
    if (result.status !== 'ok') return result;
  }
  const branch = await defaultBranch(repo, place);
  if (branch.status !== 'ok') return branch;
  const switched = await git(
    ['switch', '--discard-changes', branch.stdout],
    repo,
    place,
  );
  if (switched.status !== 'ok') return switched;
  return git(['reset', '--hard', `origin/${branch.stdout}`], repo, place);
}

export async function updateClone(
  workspace: Workspace,
  remote: string,
  slug: string,
  place: GitPlace,
): Promise<Update> {
  try {
    return await updateFolder(workspace, remote, slug, place);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      status: 'failed',
      failure: `Could not update ${remote}: ${message}`,
    };
  }
}

async function updateFolder(
  workspace: Workspace,
  remote: string,
  slug: string,
  place: GitPlace,
): Promise<Update> {
  const url = `https://${remote}.git`;
  if (!(await exists(workspace.repo))) {
    const cloned = await cloneInto(workspace, url, place);
    if (cloned.status !== 'ok') return failedUpdate(remote, cloned);
  } else if (!(await exists(path.join(workspace.repo, '.git')))) {
    return {
      status: 'failed',
      failure: `Could not update ${remote}: ${slug} folder is not a clone`,
    };
  }
  return failedUpdate(remote, await steps(workspace.repo, url, place));
}
