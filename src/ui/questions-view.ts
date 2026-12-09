import type { IssueKind } from '../git-host/kind.ts';
import type { GitHostKind } from '../team/host-cli.ts';
import type { QuestionsTracker } from './questions-api.ts';

export const QUESTIONS_ID = 'questions';
export const QUESTIONS_HEADING = 'Questions';
export const LOADING_QUESTIONS = 'Loading the questions…';
export const QUESTIONS_NOT_FOUND = 'The questions were not found on the issue.';
export const OPEN_THE_ISSUE = 'Open the issue ↗';
export const READ_FAILED = 'Could not read the questions:';
export const TRY_AGAIN = 'Try again';
export const YOUR_ANSWER = 'Your answer';
export const SENDING = 'Sending…';
export const JOB_WORKING = 'A job is already working on this issue.';
export const OPEN_THE_JOB = 'Open the job';
export const SEE_YOUR_ANSWER = 'See your answer ↗';
export const COMMENT_LABEL = 'Questions comment';

export const BLOCK_LEVEL = 2;

export const HOST_LINK: Record<GitHostKind, string> = {
  github: 'Open on GitHub ↗',
  gitlab: 'Open on GitLab ↗',
};

export const LINEAR_LINK = 'Open in Linear ↗';

export const JIRA_LINK = 'Open in Jira ↗';

export function commentLink({
  gitHost,
  tracker,
}: {
  gitHost: GitHostKind | null;
  tracker: QuestionsTracker | null;
}): string | null {
  if (tracker === 'linear') return LINEAR_LINK;
  if (tracker === 'jira') return JIRA_LINK;
  return gitHost === null ? null : HOST_LINK[gitHost];
}

export function answerButtonText(kind: IssueKind): string {
  return kind === 'bug' ? 'Answer and fix' : 'Answer and build';
}

export function postedText(kind: IssueKind): string {
  return `Answer posted. A job will write it into the spec and ${kind === 'bug' ? 'fix the bug' : 'build the issue'}.`;
}
