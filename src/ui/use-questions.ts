import { useCallback, useEffect, useRef, useState } from 'react';
import type { IssueComment } from '../git-host/issue-host.ts';
import type { IssueJob } from '../runners/job-types.ts';
import type { GitHostKind } from '../team/host-cli.ts';
import type { BuildKey } from './build-api.ts';
import type { FeatureResponse } from '../features/types.ts';
import type {
  AnswerOutcome,
  QuestionsOutcome,
  QuestionsSources,
  QuestionsTracker,
  ReadQuestions,
} from './questions-api.ts';

export type QuestionsView =
  | { state: 'loading' }
  | {
      state: 'ok';
      questions: IssueComment | null;
      gitHost: GitHostKind | null;
      tracker: QuestionsTracker | null;
    }
  | { state: 'failed'; message: string };

export type AnswerRefusal = Extract<AnswerOutcome, { status: 'refused' }>;

export interface AnswerPosted {
  jobId: number;
  job: IssueJob | null;
  warning?: string | undefined;
}

export interface Questions {
  shown: boolean;
  view: QuestionsView;
  text: string;
  sending: boolean;
  refusal: AnswerRefusal | null;
  posted: AnswerPosted | null;
  headerJob: IssueJob | null | undefined;
  setText: (text: string) => void;
  send: (onAnswer: (outcome: AnswerOutcome) => void) => void;
  retry: () => void;
  scrollOnce: () => boolean;
}

export interface QuestionsInput {
  sources: QuestionsSources | undefined;
  issue: BuildKey;
  needsSpec: boolean | undefined;
  data: unknown;
  reload: () => void;
}

interface IssueState {
  issue: string;
  wanted: boolean;
  round: number;
  view: QuestionsView;
  text: string;
  sending: boolean;
  refusal: AnswerRefusal | null;
  posted: (AnswerPosted & { data: unknown }) | null;
}

const LOADING: QuestionsView = { state: 'loading' };

function keyOf({ project, reference }: BuildKey): string {
  return `${reference} ${project}`;
}

function fresh(issue: string, round: number): IssueState {
  return {
    issue,
    wanted: false,
    round,
    view: LOADING,
    text: '',
    sending: false,
    refusal: null,
    posted: null,
  };
}

function settled(
  state: IssueState,
  issue: string,
  needsSpec: boolean | undefined,
): IssueState {
  const current = state.issue === issue ? state : fresh(issue, state.round + 1);
  if (
    needsSpec === undefined ||
    needsSpec === current.wanted ||
    current.posted !== null
  ) {
    return current;
  }
  return needsSpec
    ? { ...current, wanted: true, round: current.round + 1, view: LOADING }
    : { ...current, wanted: false };
}

type Update = (
  issueId: string,
  change: (previous: IssueState) => IssueState,
) => void;

function viewOf(outcome: QuestionsOutcome): QuestionsView {
  return outcome.status === 'ok'
    ? {
        state: 'ok',
        questions: outcome.questions,
        gitHost: outcome.gitHost,
        tracker: outcome.tracker,
      }
    : { state: 'failed', message: outcome.message };
}

function answered(
  previous: IssueState,
  outcome: AnswerOutcome,
  data: unknown,
): IssueState {
  if (outcome.status === 'posted') {
    const { jobId, job, warning } = outcome;
    return {
      ...previous,
      sending: false,
      refusal: null,
      posted: { jobId, job, warning, data },
    };
  }
  return {
    ...previous,
    sending: false,
    refusal: outcome,
    text: outcome.commentUrl === undefined ? previous.text : '',
  };
}

function useIssueState(
  id: string,
  needsSpec: boolean | undefined,
): [IssueState, Update] {
  const [stored, setStored] = useState<IssueState>(() =>
    settled(fresh(id, 0), id, needsSpec),
  );
  const state = settled(stored, id, needsSpec);
  if (state !== stored) setStored(state);
  const update = useCallback<Update>((issueId, change) => {
    setStored((previous) =>
      previous.issue === issueId ? change(previous) : previous,
    );
  }, []);
  return [state, update];
}

function useRead(
  read: ReadQuestions | undefined,
  { project, reference }: BuildKey,
  { issue, wanted, round }: IssueState,
  update: Update,
): void {
  useEffect(() => {
    if (!wanted || read === undefined) return undefined;
    let live = true;
    void read({ project, reference }).then((outcome) => {
      if (!live) return;
      update(issue, (previous) =>
        previous.round === round
          ? { ...previous, view: viewOf(outcome) }
          : previous,
      );
    });
    return () => {
      live = false;
    };
  }, [read, project, reference, issue, wanted, round, update]);
}

function useSend(
  { sources, issue, data, reload }: QuestionsInput,
  state: IssueState,
  update: Update,
): Questions['send'] {
  const latest = useRef({ id: state.issue, data });
  useEffect(() => {
    latest.current = { id: state.issue, data };
  });
  const answer = sources?.answerQuestions;
  const { project, reference } = issue;
  const { issue: id, text, sending } = state;
  return useCallback(
    (onAnswer) => {
      if (answer === undefined || text.trim() === '' || sending) return;
      update(id, (previous) => ({ ...previous, sending: true }));
      void answer({ project, reference }, text).then((outcome) => {
        if (latest.current.id !== id) return;
        onAnswer(outcome);
        update(id, (previous) =>
          answered(previous, outcome, latest.current.data),
        );
        if (outcome.status === 'posted') reload();
      });
    },
    [answer, id, project, reference, reload, sending, text, update],
  );
}

function useScrollOnce(id: string): () => boolean {
  const scrolled = useRef<string | null>(null);
  return useCallback(() => {
    if (scrolled.current === id) return false;
    scrolled.current = id;
    return true;
  }, [id]);
}

export function useQuestions(input: QuestionsInput): Questions {
  const { sources, needsSpec, data } = input;
  const id = keyOf(input.issue);
  const [state, update] = useIssueState(id, needsSpec);
  useRead(sources?.readQuestions, input.issue, state, update);
  const send = useSend(input, state, update);
  const scrollOnce = useScrollOnce(id);
  const { posted } = state;
  return {
    shown:
      sources !== undefined &&
      (posted !== null || (state.wanted && needsSpec === true)),
    view: state.view,
    text: state.text,
    sending: state.sending,
    refusal: state.refusal,
    posted:
      posted === null
        ? null
        : { jobId: posted.jobId, job: posted.job, warning: posted.warning },
    headerJob:
      posted !== null && posted.data === data
        ? (posted.job ?? undefined)
        : undefined,
    setText: (text) => {
      update(id, (previous) => ({ ...previous, text }));
    },
    send,
    scrollOnce,
    retry: () => {
      update(id, (previous) => ({
        ...previous,
        round: previous.round + 1,
        view: LOADING,
      }));
    },
  };
}

export function needsSpecOf(
  response: FeatureResponse | undefined,
  { project, reference }: BuildKey,
  requested: number | undefined,
): boolean | undefined {
  if (response?.status !== 'ok' || requested !== undefined) return undefined;
  const { feature } = response;
  if (feature.project !== project || feature.reference !== reference) {
    return undefined;
  }
  return feature.detail?.outcome.stage === 'needs-spec';
}

export function useIssueQuestions(
  sources: QuestionsSources | undefined,
  {
    issue,
    response,
    requested,
    reload,
  }: {
    issue: BuildKey;
    response: FeatureResponse | undefined;
    requested: number | undefined;
    reload: () => void;
  },
): Questions {
  return useQuestions({
    sources,
    issue,
    needsSpec: needsSpecOf(response, issue, requested),
    data: response,
    reload,
  });
}
