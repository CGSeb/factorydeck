import type { IssueKind } from '../git-host/kind.ts';
import { displayReference } from '../issues/reference.ts';
import { cutText } from '../runners/cut-text.ts';
import type { JobKind } from '../runners/job-types.ts';
import { MAX_LINE, MAX_TITLE } from './message.ts';
import type { Message } from './types.ts';

export const NO_REASON = 'No reason given.';

const KIND_NAMES: Record<JobKind, string> = {
  build: 'Build',
  fix: 'Fix',
  answer: 'Answer',
  changes: 'Changes',
};

export interface FailedJob {
  jobId: number;
  runId: number;
  run: number;
  kind: JobKind;
  reference: string;
  issueTitle: string | null;
  issueKind: IssueKind | null;
  failure: string | null;
  runner: string;
  automatic: boolean;
  project: string;
}

export function withEllipsis(text: string, max: number): string {
  return text.length <= max ? text : `${cutText(text, max - 1)}…`;
}

function titleOf(failed: FailedJob): string {
  const head = `${KIND_NAMES[failed.kind]} failed · ${displayReference(failed.reference)}`;
  return withEllipsis(
    failed.issueTitle === null ? head : `${head} ${failed.issueTitle}`,
    MAX_TITLE,
  );
}

function issuePath(failed: FailedJob): string {
  const page = failed.issueKind === 'bug' ? 'bugs' : 'features';
  return `/${page}/${encodeURIComponent(failed.reference)}?project=${encodeURIComponent(failed.project)}`;
}

export function jobFailedMessage(failed: FailedJob): Message {
  const failure = failed.failure === '' ? null : failed.failure;
  const issueTitle =
    failed.issueTitle === null
      ? null
      : withEllipsis(failed.issueTitle, MAX_TITLE);
  return {
    title: titleOf(failed),
    lines: [
      withEllipsis(failure ?? NO_REASON, MAX_LINE),
      withEllipsis(`Run ${String(failed.run)} on ${failed.runner}`, MAX_LINE),
    ],
    links: [
      { label: 'Open the job', path: `/jobs/${String(failed.jobId)}` },
      { label: 'Open the issue', path: issuePath(failed) },
    ],
    data: {
      jobId: failed.jobId,
      runId: failed.runId,
      run: failed.run,
      kind: failed.kind,
      issue: { reference: failed.reference, title: issueTitle },
      failure,
      runner: failed.runner,
      automatic: failed.automatic,
    },
  };
}
