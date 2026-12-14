import { useCallback, useEffect, useState } from 'react';
import type { IssueJob } from '../runners/job-types.ts';
import type { BuildKey } from './build-api.ts';

/** The state an issue page block keeps for one issue, reset when the issue changes. */
export interface IssueBlockState<V> {
  issue: string;
  round: number;
  view: V;
  posted: { job: IssueJob | null; data: unknown } | null;
}

export type Update<S> = (issueId: string, change: (previous: S) => S) => void;

export function keyOf({ project, reference }: BuildKey): string {
  return `${reference} ${project}`;
}

/**
 * Keeps the block state of issue `id`, settled against `wanted` on every
 * render; `update` changes it only while it is still the state of `issueId`.
 */
export function useIssueState<S extends { issue: string }, W>(
  id: string,
  wanted: W,
  fresh: (issue: string, round: number) => S,
  settled: (state: S, issue: string, wanted: W) => S,
): [S, Update<S>] {
  const [stored, setStored] = useState<S>(() =>
    settled(fresh(id, 0), id, wanted),
  );
  const state = settled(stored, id, wanted);
  if (state !== stored) setStored(state);
  const update = useCallback<Update<S>>((issueId, change) => {
    setStored((previous) =>
      previous.issue === issueId ? change(previous) : previous,
    );
  }, []);
  return [state, update];
}

/** How a block reads its view: `read` runs while `wants` holds, once per round. */
export interface BlockRead<O, V> {
  read: ((key: BuildKey) => Promise<O>) | undefined;
  wants: boolean;
  viewOf: (outcome: O) => V;
}

export function useRead<V, S extends IssueBlockState<V>, O>(
  { read, wants, viewOf }: BlockRead<O, V>,
  { project, reference }: BuildKey,
  { issue, round }: S,
  update: Update<S>,
): void {
  useEffect(() => {
    if (!wants || read === undefined) return undefined;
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
  }, [read, project, reference, issue, wants, round, viewOf, update]);
}

/** The job the page header shows while the data it was posted with is still on screen. */
export function headerJobOf(
  posted: IssueBlockState<unknown>['posted'],
  data: unknown,
): IssueJob | null | undefined {
  return posted !== null && posted.data === data
    ? (posted.job ?? undefined)
    : undefined;
}
