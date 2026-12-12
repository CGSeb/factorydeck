import type { Decorator } from '@storybook/react-vite';
import { type ReactElement, Fragment, createElement } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { within } from 'storybook/test';
import type { BugGroup } from '../bugs/types.ts';
import { BUG_GROUP_FOLDS } from './bugs-view.ts';
import {
  groupNoteTexts,
  groupToggleTexts,
} from './components/grouped-story.ts';
import { type GroupFolds, writeGroupFolds } from './group-folds.ts';

export const FIXED_OPEN: GroupFolds<BugGroup> = { fixed: 'open' };

function Location(): ReactElement {
  const { pathname, search } = useLocation();
  return createElement(
    'output',
    { 'aria-label': 'Address' },
    `${pathname}${search}`,
  );
}

export function bugsAt(fallback: string): Decorator {
  return (Story, { parameters }) => {
    writeGroupFolds(
      BUG_GROUP_FOLDS,
      parameters['fixedOpen'] === true ? FIXED_OPEN : {},
    );
    const entry: unknown = parameters['entry'];
    return createElement(
      MemoryRouter,
      { initialEntries: [typeof entry === 'string' ? entry : fallback] },
      createElement(
        Routes,
        null,
        createElement(Route, {
          path: '/bugs',
          element: createElement(
            Fragment,
            null,
            createElement(Story),
            createElement(Location),
          ),
        }),
        createElement(Route, {
          path: '/bugs/:reference',
          element: createElement(Location),
        }),
      ),
    );
  };
}

export function groupHeaders(canvasElement: HTMLElement): string[] {
  return groupToggleTexts(canvasElement);
}

export function groupNotes(canvasElement: HTMLElement): string[] {
  return groupNoteTexts(canvasElement);
}

export function bugsCard(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('region', { name: 'Bugs' });
}

export function stageStrip(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('group', { name: 'Stages' });
}

export function stripTexts(canvasElement: HTMLElement): string[] {
  return within(stageStrip(canvasElement))
    .getAllByRole('button')
    .map((button) => button.textContent);
}
