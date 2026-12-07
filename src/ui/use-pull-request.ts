import { useCallback, useEffect, useRef, useState } from 'react';
import type { FeatureResponse } from '../features/types.ts';
import type { IssueJob } from '../runners/job-types.ts';
import type { BuildKey } from './build-api.ts';
import type { PullRequestSources } from './pull-request-api.ts';
import {
  type ChangesPosted,
  type ChangesRefusal,
  type IssueState,
  LOADING,
  type MergeRefusal,
  type PullRequestRead,
  type Update,
  asked,
  collectedRequest,
  fresh,
  isShown,
  keyOf,
  settled,
  viewOf,
} from './pull-request-state.ts';

export type { ChangesRefusal } from './pull-request-state.ts';

export interface PullRequestBlockState {
  shown: boolean;
  view: PullRequestRead;
  confirming: boolean;
  merging: boolean;
  merged: boolean;
  mergeRefusal: MergeRefusal | null;
  asking: boolean;
  text: string;
  sending: boolean;
  refusal: ChangesRefusal | null;
  posted: ChangesPosted | null;
  headerJob: IssueJob | null | undefined;
}

export interface PullRequestActions {
  openMerge: () => void;
  cancelMerge: () => void;
  confirmMerge: () => void;
  openAsk: () => void;
  closeAsk: () => void;
  setText: (text: string) => void;
  send: () => void;
  reread: () => void;
  scrollOnce: () => boolean;
}

export type PullRequest = PullRequestBlockState & PullRequestActions;

export interface PullRequestInput {
  sources: PullRequestSources | undefined;
  issue: BuildKey;
  collected: number | null | undefined;
  data: unknown;
  olderVersion: boolean;
  reload: () => void;
}

function useIssueState(
  id: string,
  collected: number | null | undefined,
): [IssueState, Update] {
  const [stored, setStored] = useState<IssueState>(() =>
    settled(fresh(id, 0), id, collected),
  );
  const state = settled(stored, id, collected);
  if (state !== stored) setStored(state);
  const update = useCallback<Update>((issueId, change) => {
    setStored((previous) =>
      previous.issue === issueId ? change(previous) : previous,
    );
  }, []);
  return [state, update];
}

function useRead(
  sources: PullRequestSources | undefined,
  { project, reference }: BuildKey,
  { issue, wanted, posted, round }: IssueState,
  update: Update,
): void {
  const read = sources?.readPullRequest;
  const wantsRead = wanted !== null || posted !== null;
  useEffect(() => {
    if (!wantsRead || read === undefined) return undefined;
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
  }, [read, project, reference, issue, wantsRead, round, update]);
}

function useLatest<T>(value: T): { current: T } {
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  return latest;
}

function useMerge(
  { sources, issue }: PullRequestInput,
  state: IssueState,
  update: Update,
): () => void {
  const merge = sources?.mergePullRequest;
  const { project, reference } = issue;
  const { issue: id, view, merging, sending } = state;
  const headSha =
    view.state === 'ok' && view.pullRequest !== null
      ? view.pullRequest.headSha
      : undefined;
  return useCallback(() => {
    if (merge === undefined || headSha === undefined || merging || sending) {
      return;
    }
    update(id, (previous) => ({
      ...previous,
      merging: true,
      mergeRefusal: null,
      refusal: null,
    }));
    void merge({ project, reference }, headSha).then((outcome) => {
      update(id, (previous) => ({
        ...previous,
        confirming: false,
        merging: false,
        merged: outcome.status === 'merged',
        mergeRefusal: outcome.status === 'merged' ? null : outcome,
      }));
    });
  }, [merge, headSha, merging, sending, update, id, project, reference]);
}

function useSend(
  { sources, issue, data, reload }: PullRequestInput,
  state: IssueState,
  update: Update,
): () => void {
  const latest = useLatest(data);
  const ask = sources?.askForChanges;
  const { project, reference } = issue;
  const { issue: id, text, sending, merging } = state;
  return useCallback(() => {
    if (ask === undefined || text.trim() === '' || sending || merging) return;
    update(id, (previous) => ({
      ...previous,
      sending: true,
      refusal: null,
      mergeRefusal: null,
      posted: null,
    }));
    void ask({ project, reference }, text).then((outcome) => {
      update(id, (previous) => asked(previous, outcome, latest.current));
      if (outcome.status === 'posted') reload();
    });
  }, [
    ask,
    text,
    sending,
    merging,
    update,
    id,
    project,
    reference,
    latest,
    reload,
  ]);
}

function useScrollOnce(id: string): () => boolean {
  const scrolled = useRef<string | null>(null);
  return useCallback(() => {
    if (scrolled.current === id) return false;
    scrolled.current = id;
    return true;
  }, [id]);
}

export function usePullRequest(input: PullRequestInput): PullRequest {
  const { sources, collected, data } = input;
  const id = keyOf(input.issue);
  const [state, update] = useIssueState(id, collected);
  useRead(sources, input.issue, state, update);
  const confirmMerge = useMerge(input, state, update);
  const send = useSend(input, state, update);
  const scrollOnce = useScrollOnce(id);
  const { posted } = state;
  const change = (patch: (previous: IssueState) => Partial<IssueState>) => {
    update(id, (previous) => ({ ...previous, ...patch(previous) }));
  };
  return {
    shown: !input.olderVersion && isShown(sources, state),
    view: state.view,
    confirming: state.confirming,
    merging: state.merging,
    merged: state.merged,
    mergeRefusal: state.mergeRefusal,
    asking: state.asking,
    text: state.text,
    sending: state.sending,
    refusal: state.refusal,
    posted: posted === null ? null : { jobId: posted.jobId, job: posted.job },
    headerJob:
      posted !== null && posted.data === data
        ? (posted.job ?? undefined)
        : undefined,
    openMerge: () => {
      change(() => ({ confirming: true }));
    },
    cancelMerge: () => {
      change((previous) => ({ confirming: previous.merging }));
    },
    confirmMerge,
    openAsk: () => {
      change(() => ({ asking: true }));
    },
    closeAsk: () => {
      change((previous) => ({ asking: previous.sending }));
    },
    setText: (text) => {
      change(() => ({ text }));
    },
    send,
    reread: () => {
      change((previous) => ({
        round: previous.round + 1,
        view: LOADING,
        mergeRefusal: null,
      }));
    },
    scrollOnce,
  };
}

export function useIssuePullRequest(
  sources: PullRequestSources | undefined,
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
): PullRequest {
  return usePullRequest({
    sources,
    issue,
    collected: collectedRequest(response, issue, requested),
    data: response,
    olderVersion: requested !== undefined,
    reload,
  });
}
