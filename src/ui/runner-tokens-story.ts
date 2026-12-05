import { fn, within } from 'storybook/test';
import type {
  LoadRunnerTokens,
  RunnerTokensView,
} from './runner-tokens-api.ts';
import {
  createAnswer,
  createdToken,
  revokeAnswer,
  someTokens,
  tokensLoaderOf,
  tokensResponse,
} from './runner-tokens-fixtures.ts';
import { projectsLoaderOf, saveAnswer } from './runner-projects-fixtures.ts';
import type { RunnerTokensSources } from './RunnerTokensSection.tsx';
import { someRunners } from './runners-fixtures.ts';
import { heldAfterFirst, type StoryGate } from './story-gate.ts';

export function tokenSources(
  loadTokens: LoadRunnerTokens = tokensLoaderOf(tokensResponse(someTokens)),
): RunnerTokensSources {
  return {
    loadTokens: fn(loadTokens),
    createToken: fn(createAnswer(createdToken())),
    revokeToken: fn(revokeAnswer({ status: 'removed' })),
    loadProjects: fn(projectsLoaderOf()),
    saveTokenProjects: fn(saveAnswer()),
    saveRunnerProjects: fn(saveAnswer()),
  };
}

export function answers(
  ...views: (RunnerTokensView | undefined)[]
): LoadRunnerTokens {
  let call = 0;
  return () => {
    const view = views[Math.min(call, views.length - 1)];
    call += 1;
    return Promise.resolve(view);
  };
}

/**
 * Like `answers`, but each answer after the first waits for `gate`, so a
 * play function checks the first answer before any reload lands.
 */
export function heldAnswers(
  gate: StoryGate,
  ...views: (RunnerTokensView | undefined)[]
): LoadRunnerTokens {
  return heldAfterFirst(
    gate,
    (call) => views[Math.min(call - 1, views.length - 1)],
  );
}

export const FAST = {
  status: 'ok',
  refreshSeconds: 0.05,
  runners: someRunners,
} as const;

export async function section(
  canvasElement: HTMLElement,
): Promise<HTMLElement> {
  const heading = await within(canvasElement).findByRole('heading', {
    level: 2,
    name: 'Runner tokens',
  });
  return heading.closest<HTMLElement>('.fd-runner-tokens') ?? canvasElement;
}

export function hasSection(canvasElement: HTMLElement): boolean {
  return (
    within(canvasElement).queryByRole('heading', {
      level: 2,
      name: 'Runner tokens',
    }) !== null
  );
}

export function tokenNames(canvasElement: HTMLElement): string[] {
  const table = within(canvasElement).queryByRole('table', {
    name: 'Runner tokens',
  });
  return [...(table?.querySelectorAll('tbody th') ?? [])].map(
    (cell) => cell.textContent,
  );
}
