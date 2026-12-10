import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  gitHostProject,
  project,
  projectGitHost,
  projectIssue,
  projectRequest,
} from '../db/schema.ts';
import { hasEffectiveToken } from '../team/effective-token.ts';
import { type ProjectNames, projectNames } from '../projects/names.ts';
import { type IssueKind, kindOf } from './kind.ts';
import { closedMerge, issueMilestones } from './milestones.ts';
import { type StageLabels, issueOutcome, mergedRequest } from './outcome.ts';
import {
  type RequestRow,
  outcomeRequest,
  requestState,
} from './outcome-request.ts';
import { numberOf } from '../issues/reference.ts';
import { closingReportTexts, withTexts } from './request-texts.ts';
import { runFinishedAt } from './store.ts';
import type {
  ChecksSummary,
  ClosingRequest,
  CollectionFailure,
  CollectionStatus,
  GitHostName,
  IssueDetail,
  IssueLabel,
  IssueOutcome,
  IssueState,
  MissingToken,
  WorkItemIssue,
} from './types.ts';
import { trackerNameOf } from './types.ts';

function issueState(value: string): IssueState {
  return value === 'closed' ? 'closed' : 'open';
}

function checksOf(value: string): ChecksSummary {
  return value === 'passing' || value === 'failing' || value === 'pending'
    ? value
    : 'none';
}

function gitHostOf(value: string | null): GitHostName | null {
  return value === 'github' || value === 'gitlab' ? value : null;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export type { RequestRow };

export type IssueRow = typeof projectIssue.$inferSelect;

export function outcomeOf(
  issue: IssueRow,
  requests: RequestRow[],
  state: { stageLabels: StageLabels | null; autoMerge: boolean | null },
): IssueOutcome {
  return issueOutcome(
    {
      state: issueState(issue.state),
      labels: issue.labels.map((label) => label.name),
      reopened: issue.reopened,
      needsSpec: issue.needsSpec,
    },
    requests.map(outcomeRequest),
    { labels: state.stageLabels, autoMerge: state.autoMerge },
  );
}

function closingRequest(request: RequestRow): ClosingRequest {
  return {
    number: request.number,
    title: request.title,
    url: request.url,
    state: requestState(request.state),
    draft: request.draft,
    checks: checksOf(request.checks),
    createdAt: request.createdAt.toISOString(),
  };
}

function sortedLabels(labels: IssueLabel[]): IssueLabel[] {
  return [...labels].sort(
    (a, b) =>
      compareText(a.name.toLowerCase(), b.name.toLowerCase()) ||
      compareText(a.name, b.name),
  );
}

export type OutcomeLookup = (key: { project: string; reference: string }) => {
  issue: WorkItemIssue;
  outcome: IssueOutcome | null;
  kind: IssueKind | null;
};

function unknownIssue(
  status: 'not-collected' | 'not-found',
): ReturnType<OutcomeLookup> {
  return { issue: { status }, outcome: null, kind: null };
}

export async function lookupOutcomes(
  db: Database,
  keys: readonly { project: string; reference: string }[],
): Promise<OutcomeLookup> {
  const projects = [...new Set(keys.map((key) => key.project))];
  if (projects.length === 0) return () => unknownIssue('not-collected');
  const [states, issues, requests] = await Promise.all([
    db
      .select({
        project: projectGitHost.project,
        stageLabels: projectGitHost.stageLabels,
        autoMerge: projectGitHost.autoMerge,
        bugLabel: projectGitHost.bugLabel,
      })
      .from(projectGitHost)
      .where(
        and(
          inArray(projectGitHost.project, projects),
          isNotNull(projectGitHost.syncedFrom),
        ),
      ),
    db
      .select()
      .from(projectIssue)
      .where(
        sql`(${projectIssue.project}, ${projectIssue.ref}) in (${sql.join(
          keys.map((key) => sql`(${key.project}, ${key.reference})`),
          sql`, `,
        )})`,
      ),
    db
      .select()
      .from(projectRequest)
      .where(inArray(projectRequest.project, projects)),
  ]);
  const stateOf = new Map(states.map((row) => [row.project, row]));
  const issueOf = new Map(
    issues.map((row) => [`${row.ref} ${row.project}`, row]),
  );
  return ({ project, reference: ref }) => {
    const state = stateOf.get(project);
    if (state === undefined) return unknownIssue('not-collected');
    const issue = issueOf.get(`${ref} ${project}`);
    if (issue === undefined) {
      return unknownIssue(
        numberOf(ref) === null ? 'not-collected' : 'not-found',
      );
    }
    const closing = requests.filter(
      (request) => request.project === project && request.closes.includes(ref),
    );
    return {
      issue: { status: 'found', title: issue.title, url: issue.url },
      outcome: outcomeOf(issue, closing, state),
      kind: kindOf(issue, state.bugLabel),
    };
  };
}

export async function issueDetail(
  db: Database,
  project: string,
  ref: string,
  { reportTexts = false }: { reportTexts?: boolean } = {},
): Promise<IssueDetail | null> {
  const [[state], [issue], requests, texts] = await Promise.all([
    db
      .select({
        gitHost: projectGitHost.gitHost,
        stageLabels: projectGitHost.stageLabels,
        autoMerge: projectGitHost.autoMerge,
      })
      .from(projectGitHost)
      .where(
        and(
          eq(projectGitHost.project, project),
          isNotNull(projectGitHost.syncedFrom),
        ),
      ),
    db
      .select()
      .from(projectIssue)
      .where(and(eq(projectIssue.project, project), eq(projectIssue.ref, ref))),
    db
      .select()
      .from(projectRequest)
      .where(
        and(
          eq(projectRequest.project, project),
          sql`${projectRequest.closes} @> ${JSON.stringify([ref])}::jsonb`,
        ),
      )
      .orderBy(desc(projectRequest.createdAt), desc(projectRequest.number)),
    reportTexts ? closingReportTexts(db, project, ref) : null,
  ]);
  const gitHost = gitHostOf(state?.gitHost ?? null);
  if (state === undefined || gitHost === null || issue === undefined) {
    return null;
  }
  return {
    gitHost,
    number: issue.number,
    reference: issue.ref,
    title: issue.title,
    url: issue.url,
    state: issueState(issue.state),
    labels: sortedLabels(issue.labels),
    requests: requests.map(closingRequest),
    outcome: outcomeOf(issue, requests, state),
    milestones: issueMilestones(
      withTexts(requests, texts),
      issue.needsSpec,
      state.autoMerge,
      closedMerge(issue, mergeTimeOf(requests)),
    ),
  };
}

function mergeTimeOf(requests: readonly RequestRow[]): number | null {
  const merged = mergedRequest(requests.map(outcomeRequest));
  return merged === undefined
    ? null
    : Date.parse(merged.mergedAt ?? merged.updatedAt);
}

async function missingTokens(
  db: Database,
  names: ProjectNames,
  failed: ReadonlySet<string>,
): Promise<MissingToken[]> {
  const rows = await db
    .select({ slug: project.slug, hasToken: hasEffectiveToken })
    .from(project);
  const missing = new Set(
    rows
      .filter((row) => !row.hasToken && !failed.has(row.slug))
      .map((row) => row.slug),
  );
  return names
    .options()
    .filter((option) => missing.has(option.project))
    .map((option) => ({ project: option.project, name: option.name }));
}

export async function collectionStatus(
  db: Database,
  { manager }: { manager: boolean } = { manager: false },
): Promise<CollectionStatus> {
  const [finishedAt, rows, names] = await Promise.all([
    runFinishedAt(db),
    db
      .select({
        project: projectGitHost.project,
        error: projectGitHost.error,
        errorGitHost: projectGitHost.errorGitHost,
        gitHost: projectGitHost.gitHost,
        errorTracker: gitHostProject.errorTracker,
      })
      .from(projectGitHost)
      .innerJoin(
        gitHostProject,
        eq(gitHostProject.remote, projectGitHost.remote),
      )
      .where(isNotNull(projectGitHost.error))
      .orderBy(projectGitHost.project),
    projectNames(db),
  ]);
  const failures: CollectionFailure[] = [];
  for (const row of rows) {
    if (row.error === null) continue;
    failures.push({
      project: row.project,
      name: names.label(row.project),
      gitHost: gitHostOf(row.errorGitHost) ?? gitHostOf(row.gitHost),
      tracker: trackerNameOf(row.errorTracker),
      reason: row.error,
    });
  }
  failures.sort(
    (a, b) =>
      compareText(a.name.toLowerCase(), b.name.toLowerCase()) ||
      compareText(a.project, b.project),
  );
  return {
    collectedAt: finishedAt?.toISOString() ?? null,
    failures,
    missingTokens: manager
      ? await missingTokens(
          db,
          names,
          new Set(failures.map((failure) => failure.project)),
        )
      : [],
  };
}
