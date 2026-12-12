import type { Decorator } from '@storybook/react-vite';
import { type ReactElement, Fragment, createElement } from 'react';
import {
  MemoryRouter,
  Route,
  Routes,
  type RoutesProps,
  useLocation,
} from 'react-router';
import { within } from 'storybook/test';
import type { ListGroup } from './features-list.ts';
import { type GroupFolds, writeGroupFolds } from './group-folds.ts';
import { ISSUE_GROUP_FOLDS } from './issue-groups-state.ts';
import { useRestoredLocation } from './selection-store.ts';
import { titleText } from './row-title.ts';

export const ENDED_GROUPS_OPEN: GroupFolds<ListGroup> = {
  merged: 'open',
  closed: 'open',
};

export function withGroupFolds(folds: GroupFolds<ListGroup>): Decorator {
  return (Story) => {
    writeGroupFolds(ISSUE_GROUP_FOLDS, folds);
    return createElement(Story);
  };
}

function Location(): ReactElement {
  const { pathname, search } = useLocation();
  return createElement(
    'output',
    { 'aria-label': 'Address' },
    `${pathname}${search}`,
  );
}

function RestoringRoutes({ children }: RoutesProps): ReactElement {
  return createElement(Routes, { location: useRestoredLocation() }, children);
}

function writeStored(stored: unknown): boolean {
  if (typeof stored !== 'object' || stored === null) return false;
  for (const [key, value] of Object.entries(stored)) {
    if (typeof value === 'string') window.localStorage.setItem(key, value);
  }
  return true;
}

export function routed(fallback: string): Decorator {
  return (Story, { parameters }) => {
    writeGroupFolds(ISSUE_GROUP_FOLDS, {});
    const entry: unknown = parameters['entry'];
    const restoring = writeStored(parameters['stored']);
    return createElement(
      MemoryRouter,
      { initialEntries: [typeof entry === 'string' ? entry : fallback] },
      createElement(
        restoring ? RestoringRoutes : Routes,
        null,
        createElement(Route, {
          path: '/features',
          element: createElement(
            Fragment,
            null,
            createElement(Story),
            createElement(Location),
          ),
        }),
        createElement(Route, {
          path: '/features/:reference',
          element: createElement(Location),
        }),
      ),
    );
  };
}

export function address(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('status', { name: 'Address' });
}

export function rowHeaders(canvasElement: HTMLElement): string[] {
  return within(canvasElement).getAllByRole('rowheader').map(titleText);
}

export async function ready(canvasElement: HTMLElement): Promise<void> {
  await within(canvasElement).findByRole('rowheader', { name: / \(#61\)/ });
}
