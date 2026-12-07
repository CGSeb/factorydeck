import { numbered } from '../issues/numbered.ts';
import { referenceOf } from '../issues/reference.ts';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  defaultGitHostToken,
  gitHostProject,
  job,
  project,
  projectGitHost,
  projectIssue,
  projectRequest,
} from '../db/schema.ts';
import type { IssueTarget } from '../git-host/issue-host.ts';
import type { StageLabels } from '../git-host/outcome.ts';
import { outcomeOf } from '../git-host/query.ts';
import { missingTokenMessage } from '../git-host/types.ts';
import type { LabelChange } from '../git-host/types.ts';
import type { Transaction } from '../ingest/store.ts';
import { projectNames } from '../projects/names.ts';
import { DEFAULT_AGENT } from '../runners/agent-name.ts';
import { OPEN_STATES } from '../runners/job-types.ts';
import {
  type StoredToken,
  defaultTokenColumns,
  defaultTokenOfProject,
  effectiveToken,
  openToken,
} from '../team/effective-token.ts';
import { gitHostOf, hostOf, repositoryPathOf } from '../team/git-host-token.ts';
import type { GitHostKind } from '../team/host-cli.ts';
import type { SecretKey } from '../team/token-cipher.ts';

export const ISSUE_LOCK = 1_990_003;

type Reader = Database | Transaction;

export interface AnswerProject {
  id: number;
  slug: string;
  remote: string;
  agent: string;
  mergeMethod: string | null;
  runnerLabels: string[];
  model: string | null;
  effort: string | null;
  gitHost: GitHostKind | null;
  token: StoredToken | undefined;
  tracked: boolean;
}

export interface AnswerIssue {
  url: string;
  needsSpec: LabelChange[];
  waiting: boolean;
  stageLabels: StageLabels | null;
}

export async function answerProject(
  db: Reader,
  slug: string,
): Promise<AnswerProject | undefined> {
  const [row] = await db
    .select({
      id: project.id,
      slug: project.slug,
      remote: project.remote,
      agent: gitHostProject.agent,
      mergeMethod: gitHostProject.mergeMethod,
      runnerLabels: project.runnerLabels,
      model: project.model,
      effort: project.effort,
      storedGitHost: project.gitHost,
      ciphertext: project.tokenCiphertext,
      trackerConnectionId: project.trackerConnectionId,
      ...defaultTokenColumns,
    })
    .from(project)
    .leftJoin(gitHostProject, eq(gitHostProject.remote, project.remote))
    .leftJoin(defaultGitHostToken, defaultTokenOfProject)
    .where(eq(project.slug, slug));
  if (row === undefined) return undefined;
  return {
    id: row.id,
    slug: row.slug,
    remote: row.remote,
    agent: row.agent ?? DEFAULT_AGENT,
    mergeMethod: row.mergeMethod,
    runnerLabels: row.runnerLabels,
    model: row.model,
    effort: row.effort,
    gitHost: gitHostOf(row.remote, row.storedGitHost),
    token: effectiveToken(row),
    tracked: row.trackerConnectionId !== null,
  };
}

export async function answerIssue(
  db: Reader,
  slug: string,
  number: number,
): Promise<AnswerIssue | undefined> {
  const ref = referenceOf(number);
  const [rows, [state], requests] = await Promise.all([
    db
      .select()
      .from(projectIssue)
      .where(and(eq(projectIssue.project, slug), eq(projectIssue.ref, ref))),
    db
      .select({
        stageLabels: projectGitHost.stageLabels,
        autoMerge: projectGitHost.autoMerge,
      })
      .from(projectGitHost)
      .where(eq(projectGitHost.project, slug)),
    db
      .select()
      .from(projectRequest)
      .where(
        and(
          eq(projectRequest.project, slug),
          sql`${projectRequest.closes} @> ${JSON.stringify([ref])}::jsonb`,
        ),
      ),
  ]);
  const [issue] = numbered(rows);
  if (issue === undefined) return undefined;
  const stageLabels = state?.stageLabels ?? null;
  const outcome = outcomeOf(issue, requests, {
    stageLabels,
    autoMerge: state?.autoMerge ?? null,
  });
  return {
    url: issue.url,
    needsSpec: issue.needsSpec,
    waiting: outcome.stage === 'needs-spec',
    stageLabels,
  };
}

export async function openJob(
  db: Reader,
  projectId: number,
  issue: number,
): Promise<number | undefined> {
  const [open] = await db
    .select({ id: job.id })
    .from(job)
    .where(
      and(
        eq(job.projectId, projectId),
        eq(job.issueRef, referenceOf(issue)),
        inArray(job.state, [...OPEN_STATES]),
      ),
    );
  return open?.id;
}

export async function lockIssue(
  tx: Transaction,
  projectId: number,
  issue: number,
): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(${ISSUE_LOCK}, hashtext(${`${String(projectId)}:${String(issue)}`}))`,
  );
}

export type HostAccess =
  | {
      ok: true;
      target: Omit<IssueTarget, 'issue' | 'issueUrl'>;
      token: string;
    }
  | { ok: false; error: string };

export async function hostAccess(
  db: Reader,
  found: AnswerProject,
  key: SecretKey,
): Promise<HostAccess> {
  const { gitHost, token: stored } = found;
  if (gitHost === null || stored === undefined) {
    const names = await projectNames(db);
    return {
      ok: false,
      error: missingTokenMessage({ name: names.label(found.slug) }),
    };
  }
  const opened = openToken(key, stored);
  if (!opened.ok) return opened;
  return {
    ok: true,
    token: opened.token,
    target: {
      gitHost,
      host: hostOf(found.remote),
      path: repositoryPathOf(found.remote),
    },
  };
}
