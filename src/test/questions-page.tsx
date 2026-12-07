import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { vi } from 'vitest';
import type { FeatureDetail } from '../features/types.ts';
import type { IssueKind } from '../git-host/kind.ts';
import { featureResponse } from '../ui/feature-detail-fixtures.ts';
import { FeaturePage } from '../ui/FeaturePage.tsx';
import type { LoadFeature } from '../ui/features-api.ts';
import type { AnswerOutcome, QuestionsOutcome } from '../ui/questions-api.ts';
import {
  QUESTIONS_NOW,
  type QuestionsCalls,
  needsSpecFeature,
  questionSources,
} from '../ui/questions-fixtures.ts';
import { idleFeature } from '../ui/without-sessions-fixtures.ts';

export interface PageOptions {
  features?: FeatureDetail[];
  loadFeature?: LoadFeature;
  read?: () => QuestionsOutcome | Promise<QuestionsOutcome>;
  answer?: () => AnswerOutcome | Promise<AnswerOutcome>;
  kind?: IssueKind;
  query?: string;
}

function sequenceLoader(features: FeatureDetail[]): LoadFeature {
  let index = 0;
  return () => {
    const feature = features[Math.min(index, features.length - 1)];
    index += 1;
    return Promise.resolve(
      feature === undefined
        ? { status: 'not-found', refreshSeconds: 3600 }
        : featureResponse(feature),
    );
  };
}

export function questionsPage({
  features = [needsSpecFeature],
  loadFeature: load,
  read,
  answer,
  kind = 'feature',
  query = '&period=all',
}: PageOptions = {}): QuestionsCalls & {
  loadFeature: ReturnType<typeof vi.fn<LoadFeature>>;
} {
  const loadFeature = vi.fn<LoadFeature>(load ?? sequenceLoader(features));
  const calls = questionSources(read, answer);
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
              questions={calls.sources}
              now={QUESTIONS_NOW}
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

export function blockOf(): HTMLElement {
  const block = document.querySelector<HTMLElement>('#questions');
  if (block === null) throw new Error('No questions block');
  return block;
}

export async function shownBlock(): Promise<HTMLElement> {
  await screen.findByRole('heading', { name: 'Open questions' });
  return blockOf();
}

export function areaOf(block: HTMLElement): HTMLTextAreaElement {
  return within(block).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Your answer',
  });
}

export function typeAnswer(block: HTMLElement, text: string): void {
  fireEvent.change(areaOf(block), { target: { value: text } });
}

export async function press(button: HTMLElement): Promise<void> {
  await act(async () => {
    fireEvent.click(button);
    await Promise.resolve();
    await Promise.resolve();
  });
}

export async function sendAnswer(
  name = 'Answer and build',
): Promise<HTMLElement> {
  const block = await shownBlock();
  typeAnswer(block, 'Yes.');
  await press(within(block).getByRole('button', { name }));
  return block;
}
