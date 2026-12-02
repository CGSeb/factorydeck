import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { Job, JobAction, JobView, LoadJob } from './job-api.ts';
import {
  RUN_PARAM,
  type RunTab,
  jobRefreshSeconds,
  selectedTab,
} from './job-view.ts';
import { useRefreshing } from './skills-api.ts';

export interface JobState {
  view: JobView | undefined;
  answered: (job: Job) => void;
  reload: () => void;
}

const NO_REQUEST: LoadJob = () => new Promise<undefined>(() => undefined);

export function useJob(load: LoadJob, id: number | undefined): JobState {
  const [version, setVersion] = useState(0);
  const answer = useRef<Job>(undefined);
  const last = useRef<JobView & { status: 'ok' }>(undefined);
  const key = `${String(id)}:${String(version)}`;
  const view = useRefreshing<JobView>(
    key,
    async () => {
      const answeredJob = answer.current;
      answer.current = undefined;
      const shown = last.current;
      if (answeredJob !== undefined && shown?.job.id === answeredJob.id) {
        const next = { ...shown, job: answeredJob };
        last.current = next;
        return {
          ...next,
          refreshSeconds: jobRefreshSeconds(answeredJob, shown.refreshSeconds),
        };
      }
      const next = await (id === undefined ? NO_REQUEST : load)(id ?? 0);
      if (next === undefined) return undefined;
      if (next.status === 'unreachable' && last.current?.job.id === id) {
        return undefined;
      }
      if (next.status !== 'ok') return next;
      last.current = next;
      return {
        ...next,
        refreshSeconds: jobRefreshSeconds(next.job, next.refreshSeconds),
      };
    },
    `job:${String(id)}`,
  );
  return {
    view,
    answered: useCallback((job: Job) => {
      answer.current = job;
      setVersion((previous) => previous + 1);
    }, []),
    reload: useCallback(() => {
      setVersion((previous) => previous + 1);
    }, []),
  };
}

export function useRunChoice(
  tabs: readonly RunTab[] | undefined,
): [RunTab | undefined, (tab: RunTab) => void] {
  const [params, setParams] = useSearchParams();
  const param = params.get(RUN_PARAM);
  const { tab, invalid } =
    tabs === undefined
      ? { tab: undefined, invalid: false }
      : selectedTab(tabs, param);
  useEffect(() => {
    if (!invalid) return;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(RUN_PARAM);
        return next;
      },
      { replace: true },
    );
  }, [invalid, setParams]);
  return [
    tab,
    (chosen) => {
      setParams((current) => {
        const next = new URLSearchParams(current);
        if (chosen.run === undefined) next.delete(RUN_PARAM);
        else next.set(RUN_PARAM, String(chosen.attempt));
        return next;
      });
    },
  ];
}

export interface ActionMessage {
  text: string;
  jobId?: number | undefined;
}

export interface JobActionsState {
  confirming: boolean;
  busy: 'cancel' | 'rerun' | undefined;
  message: ActionMessage | undefined;
  ask: () => void;
  keep: () => void;
  confirm: () => void;
  rerun: () => void;
}

export function useJobActions(
  job: Job,
  { cancel, rerun }: { cancel: JobAction; rerun: JobAction },
  { answered, reload }: Pick<JobState, 'answered' | 'reload'>,
): JobActionsState {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<'cancel' | 'rerun'>();
  const [message, setMessage] = useState<ActionMessage>();
  async function run(kind: 'cancel' | 'rerun'): Promise<void> {
    setBusy(kind);
    setMessage(undefined);
    const outcome = await (kind === 'cancel' ? cancel : rerun)(job.id);
    setBusy(undefined);
    setConfirming(false);
    if (outcome.status === 'done') {
      answered(outcome.job);
      return;
    }
    setMessage({ text: outcome.message, jobId: outcome.jobId });
    reload();
  }
  return {
    confirming,
    busy,
    message,
    ask: () => {
      setMessage(undefined);
      setConfirming(true);
    },
    keep: () => {
      setConfirming(false);
    },
    confirm: () => {
      if (busy === undefined) void run('cancel');
    },
    rerun: () => {
      if (busy === undefined) void run('rerun');
    },
  };
}
