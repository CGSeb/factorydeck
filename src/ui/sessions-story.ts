import type { Decorator } from '@storybook/react-vite';
import { type ReactElement, Fragment, createElement } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { within } from 'storybook/test';
import type { SessionState } from '../sessions/types.ts';
import {
  type GroupFolds,
  groupFoldsKey,
  writeGroupFolds,
} from './group-folds.ts';
import { SESSION_GROUP_FOLDS } from './session-list.ts';

function Location(): ReactElement {
  const { search } = useLocation();
  return createElement('output', { 'aria-label': 'Address' }, search);
}

export const sessionsRouted: Decorator = (Story, { parameters }) => {
  writeGroupFolds(
    SESSION_GROUP_FOLDS,
    (parameters as { groupFolds?: GroupFolds<SessionState> }).groupFolds ?? {},
  );
  const entry =
    typeof parameters['entry'] === 'string'
      ? parameters['entry']
      : '/sessions?period=all';
  return createElement(
    MemoryRouter,
    { initialEntries: [entry] },
    createElement(
      Routes,
      null,
      createElement(Route, {
        path: '/sessions',
        element: createElement(
          Fragment,
          null,
          createElement(Story),
          createElement(Location),
        ),
      }),
    ),
  );
};

export function strip(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('group', { name: 'States' });
}

export function stripTexts(canvasElement: HTMLElement): string[] {
  return within(strip(canvasElement))
    .getAllByRole('button')
    .map((button) => button.textContent);
}

export function sessionsTable(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('region', { name: 'Sessions' });
}

export function rowTexts(canvasElement: HTMLElement): string[] {
  const card = sessionsTable(canvasElement);
  const heading = card.querySelector('thead tr');
  return [
    ...(heading === null ? [] : [heading.textContent]),
    ...[...card.querySelectorAll('.fd-group-toggle, tbody > tr')].map(
      (row) => row.textContent,
    ),
  ];
}

export function groupToggles(canvasElement: HTMLElement): string[] {
  return within(sessionsTable(canvasElement))
    .queryAllByRole('button')
    .filter((button) => button.hasAttribute('aria-expanded'))
    .map(
      (button) =>
        `${button.textContent} ${button.getAttribute('aria-expanded') ?? ''}`,
    );
}

export function storedGroups(): string | null {
  try {
    return window.localStorage.getItem(groupFoldsKey('sessions'));
  } catch {
    return null;
  }
}

export function address(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('status', { name: 'Address' });
}
