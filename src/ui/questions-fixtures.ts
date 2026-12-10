import type { FeatureDetail } from '../features/types.ts';
import type { IssueComment } from '../git-host/issue-host.ts';
import type { BuildKey } from './build-api.ts';
import type {
  AnswerOutcome,
  QuestionsOutcome,
  QuestionsSources,
} from './questions-api.ts';
import { readyIssue } from './ready-issue-fixtures.ts';
import { idleFeature } from './without-sessions-fixtures.ts';

export const QUESTIONS_NOW = new Date('2026-11-24T10:20:00.000Z');

export const QUESTIONS_BODY = [
  '## Open questions',
  '',
  '1. Should the export include **archived** rows?',
  '   Options: yes, no. I recommend no.',
  '2. Which date format: `YYYY-MM-DD` or the locale format?',
  '',
  'See the [export spec](https://example.com/specs/export) for context.',
].join('\n');

export const questionsComment: IssueComment = {
  url: 'https://github.com/example-org/example-app/issues/71#issuecomment-901',
  author: 'example-bot',
  createdAt: '2026-11-24T09:40:00.000Z',
  body: QUESTIONS_BODY,
};

export const needsSpecFeature: FeatureDetail = {
  ...idleFeature,
  detail: {
    ...readyIssue(71, 'Import button'),
    labels: [
      { name: 'spec', color: null },
      { name: 'agent:needs-spec', color: null },
    ],
    outcome: { stage: 'needs-spec', report: null, reworked: false },
  },
};

export const needsSpecBug: FeatureDetail = {
  ...needsSpecFeature,
  kind: 'bug',
  detail: {
    ...readyIssue(71, 'Import button', [], 'bug'),
    labels: [
      { name: 'bug', color: null },
      { name: 'agent:needs-spec', color: null },
    ],
    outcome: { stage: 'needs-spec', report: null, reworked: false },
  },
};

export const SHOWN: QuestionsOutcome = {
  status: 'ok',
  questions: questionsComment,
  gitHost: 'github',
  tracker: null,
};

export const LINEAR_SHOWN: QuestionsOutcome = {
  status: 'ok',
  questions: questionsComment,
  gitHost: 'github',
  tracker: 'linear',
};

export const JIRA_QUESTIONS_BODY = [
  'Two questions before building filter presets (see the filters guide (https://example.com/docs/filters)):',
  '',
  '1. Are presets shared with the whole team, or kept per person?',
  '2. How many presets can one person save?',
].join('\n');

export const JIRA_SHOWN: QuestionsOutcome = {
  status: 'ok',
  questions: {
    url: 'https://example.atlassian.net/browse/ABC-4?focusedCommentId=200041',
    author: 'Factory Agent',
    createdAt: '2026-11-24T09:40:00.000Z',
    body: JIRA_QUESTIONS_BODY,
  },
  gitHost: 'github',
  tracker: 'jira',
};

export const POSTED: AnswerOutcome = {
  status: 'posted',
  jobId: 170,
  job: {
    id: 170,
    state: 'queued',
    cancelRequested: false,
    kind: 'answer',
    pausedUntil: null,
  },
};

export const POSTED_WITH_WARNING: AnswerOutcome = {
  ...POSTED,
  warning:
    'Your answer is posted, but the labels could not be changed: Bad token',
};

export interface QuestionsCalls {
  sources: QuestionsSources;
  reads: BuildKey[];
  answers: { key: BuildKey; answer: string }[];
}

export function questionSources(
  read: () => QuestionsOutcome | Promise<QuestionsOutcome> = () => SHOWN,
  answer: () => AnswerOutcome | Promise<AnswerOutcome> = () => POSTED,
): QuestionsCalls {
  const reads: BuildKey[] = [];
  const answers: { key: BuildKey; answer: string }[] = [];
  return {
    reads,
    answers,
    sources: {
      readQuestions: (key) => {
        reads.push(key);
        return Promise.resolve(read());
      },
      answerQuestions: (key, text) => {
        answers.push({ key, answer: text });
        return Promise.resolve(answer());
      },
    },
  };
}

export function never<T>(): Promise<T> {
  return new Promise<T>(() => undefined);
}
