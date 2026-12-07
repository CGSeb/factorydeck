import { type ReactElement, type ReactNode, useMemo } from 'react';
import type { BoundFunctions, queries } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { fn, userEvent, within } from 'storybook/test';
import type { IssueJob } from '../runners/job-types.ts';
import type {
  AskForChanges,
  ChangesOutcome,
  MergeOutcome,
  MergePullRequest,
  PullRequestOutcome,
  ReadPullRequest,
} from '../ui/pull-request-api.ts';
import {
  CHANGES_POSTED_OUTCOME,
  LIVE,
  MERGED_OUTCOME,
} from '../ui/pull-request-fixtures.ts';
import { PullRequestBlock } from '../ui/PullRequestBlock.tsx';
import { usePullRequest } from '../ui/use-pull-request.ts';

export const ISSUE = { project: '/home/dev/example-app', reference: '71' };
export const COMMENT = 'Rename the button to Import CSV.';

function noReload(): void {
  return undefined;
}

export function PullRequestHarness({
  readPullRequest,
  mergePullRequest,
  askForChanges,
  job,
}: {
  readPullRequest: ReadPullRequest;
  mergePullRequest: MergePullRequest;
  askForChanges: AskForChanges;
  job: IssueJob | null;
}): ReactElement {
  const sources = useMemo(
    () => ({ readPullRequest, mergePullRequest, askForChanges }),
    [readPullRequest, mergePullRequest, askForChanges],
  );
  const pullRequest = usePullRequest({
    sources,
    issue: ISSUE,
    collected: 84,
    data: null,
    olderVersion: false,
    reload: noReload,
  });
  return (
    <PullRequestBlock
      pullRequest={pullRequest}
      job={pullRequest.headerJob ?? job}
    />
  );
}

export function reading(outcome: PullRequestOutcome): ReadPullRequest {
  return fn<ReadPullRequest>(() => Promise.resolve(outcome));
}

export function merging(outcome: MergeOutcome): MergePullRequest {
  return fn<MergePullRequest>(() => Promise.resolve(outcome));
}

export function asking(outcome: ChangesOutcome): AskForChanges {
  return fn<AskForChanges>(() => Promise.resolve(outcome));
}

export function PullRequestFrame({
  children,
}: {
  children: ReactNode;
}): ReactElement {
  return (
    <MemoryRouter>
      <div style={{ background: 'var(--fd-page)', padding: 24 }}>
        {children}
      </div>
    </MemoryRouter>
  );
}

export interface PullRequestArgs {
  readPullRequest: ReadPullRequest;
  mergePullRequest: MergePullRequest;
  askForChanges: AskForChanges;
  job: IssueJob | null;
}

export type Canvas = BoundFunctions<typeof queries>;

export function pullRequestArgs(): PullRequestArgs {
  return {
    readPullRequest: reading(LIVE),
    mergePullRequest: merging(MERGED_OUTCOME),
    askForChanges: asking(CHANGES_POSTED_OUTCOME),
    job: null,
  };
}

export async function shown(canvasElement: HTMLElement): Promise<Canvas> {
  const canvas = within(canvasElement);
  await canvas.findByRole('link', { name: '#84 feat: Import button ↗' });
  return canvas;
}

export async function openMerge(canvasElement: HTMLElement): Promise<Canvas> {
  const canvas = await shown(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: 'Merge' }));
  return canvas;
}

export async function openAsk(canvasElement: HTMLElement): Promise<Canvas> {
  const canvas = await shown(canvasElement);
  await userEvent.click(
    canvas.getByRole('button', { name: 'Ask for changes' }),
  );
  return canvas;
}

export async function send(canvasElement: HTMLElement): Promise<Canvas> {
  const canvas = await openAsk(canvasElement);
  await userEvent.type(
    canvas.getByRole('textbox', { name: 'What should change?' }),
    COMMENT,
  );
  await userEvent.click(canvas.getByRole('button', { name: 'Send' }));
  return canvas;
}
