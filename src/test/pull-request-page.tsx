import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { vi } from 'vitest';
import type { FeatureDetail } from '../features/types.ts';
import type { IssueKind } from '../git-host/kind.ts';
import { featureResponse } from '../ui/feature-detail-fixtures.ts';
import { FeaturePage } from '../ui/FeaturePage.tsx';
import type { LoadFeature } from '../ui/features-api.ts';
import type {
  ChangesOutcome,
  MergeOutcome,
  PullRequestOutcome,
} from '../ui/pull-request-api.ts';
import {
  PULL_REQUEST_NOW,
  type PullRequestCalls,
  pullRequestSources,
  reviewFeature,
} from '../ui/pull-request-fixtures.ts';
import { questionSources } from '../ui/questions-fixtures.ts';
import { idleFeature } from '../ui/without-sessions-fixtures.ts';

export const KEY = { project: idleFeature.project, reference: '71' };

export interface PageOptions {
  features?: FeatureDetail[];
  loadFeature?: LoadFeature;
  read?: () => PullRequestOutcome | Promise<PullRequestOutcome>;
  merge?: () => MergeOutcome | Promise<MergeOutcome>;
  ask?: () => ChangesOutcome | Promise<ChangesOutcome>;
  kind?: IssueKind;
  query?: string;
  withQuestions?: boolean;
}

function sequenceLoader(features: FeatureDetail[]): LoadFeature {
  let index = 0;
  return () => {
    const feature = features[Math.min(index, features.length - 1)];
    index += 1;
    return Promise.resolve(featureResponse(feature ?? idleFeature));
  };
}

export function page({
  features = [reviewFeature()],
  loadFeature: load,
  read,
  merge,
  ask,
  kind = 'feature',
  query = '&period=all',
  withQuestions = false,
}: PageOptions = {}): PullRequestCalls & {
  loadFeature: ReturnType<typeof vi.fn<LoadFeature>>;
} {
  const loadFeature = vi.fn<LoadFeature>(load ?? sequenceLoader(features));
  const calls = pullRequestSources(read, merge, ask);
  render(
    <MemoryRouter
      initialEntries={[
        `/${kind}s/71?project=${encodeURIComponent(idleFeature.project)}${query}`,
      ]}
    >
      <Routes>
        <Route
          path={`/${kind}s/:reference`}
          element={
            <FeaturePage
              kind={kind}
              loadFeature={loadFeature}
              pullRequests={calls.sources}
              questions={withQuestions ? questionSources().sources : undefined}
              now={PULL_REQUEST_NOW}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return { loadFeature, ...calls };
}

export async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

export async function press(button: HTMLElement): Promise<void> {
  await act(async () => {
    fireEvent.click(button);
    await Promise.resolve();
    await Promise.resolve();
  });
}

export async function shownBlock(): Promise<HTMLElement> {
  await screen.findByRole('link', { name: '#84 feat: Import button ↗' });
  const block = document.querySelector<HTMLElement>('#pull-request');
  if (block === null) throw new Error('No pull request block');
  return block;
}

export function button(block: HTMLElement, name: string): HTMLButtonElement {
  return within(block).getByRole<HTMLButtonElement>('button', { name });
}

export async function merged(block: HTMLElement): Promise<void> {
  await press(button(block, 'Merge'));
  const dialog = screen.getByRole('dialog', { name: 'Merge #84?' });
  await press(within(dialog).getByRole('button', { name: 'Merge' }));
}

export async function sendChanges(
  block: HTMLElement,
  text = 'Rename it.',
): Promise<void> {
  await press(button(block, 'Ask for changes'));
  fireEvent.change(
    within(block).getByRole('textbox', { name: 'What should change?' }),
    { target: { value: text } },
  );
  await press(button(block, 'Send'));
}
