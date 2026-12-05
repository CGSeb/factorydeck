import type { Decorator } from '@storybook/react-vite';
import { type ReactElement, createElement } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { within } from 'storybook/test';
import {
  type GroupFolds,
  groupFoldsKey,
  writeGroupFolds,
} from './group-folds.ts';
import type { JobFilter } from './jobs-api.ts';
import { JOB_GROUP_FOLDS } from './jobs-view.ts';

function Address(): ReactElement {
  const { pathname, search } = useLocation();
  return createElement(
    'output',
    { 'aria-label': 'Address' },
    `${pathname}${search}`,
  );
}

export const atJobsPath: Decorator = (Story, { parameters }) => {
  writeGroupFolds(
    JOB_GROUP_FOLDS,
    (parameters as { groupFolds?: GroupFolds<JobFilter> }).groupFolds ?? {},
  );
  return createElement(
    MemoryRouter,
    {
      initialEntries: [
        typeof parameters['path'] === 'string'
          ? parameters['path']
          : '/jobs?project=example-app',
      ],
    },
    createElement(Story),
    createElement(Address),
  );
};

export function address(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('status', { name: 'Address' });
}

export function strip(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('group', { name: 'States' });
}

export function pill(canvasElement: HTMLElement, name: RegExp): HTMLElement {
  return within(strip(canvasElement)).getByRole('button', { name });
}

export function pillTexts(canvasElement: HTMLElement): (string | null)[] {
  return within(strip(canvasElement))
    .getAllByRole('button')
    .map((button) => button.textContent);
}

export function groupHeaders(table: HTMLElement): (string | null)[] {
  return within(table)
    .getAllByRole('columnheader')
    .filter((cell) => cell.getAttribute('scope') === 'colgroup')
    .map((cell) => cell.textContent);
}

export function columns(table: HTMLElement): (string | null)[] {
  return within(table)
    .getAllByRole('columnheader')
    .filter((cell) => cell.getAttribute('scope') === 'col')
    .map((cell) => cell.textContent);
}

export function jobRows(table: HTMLElement): HTMLElement[] {
  return within(table)
    .getAllByRole('row')
    .filter(
      (row) =>
        row.closest('tbody') !== null &&
        !row.classList.contains('fd-table-group'),
    );
}

export function groupButton(table: HTMLElement, name: RegExp): HTMLElement {
  return within(table).getByRole('button', { name });
}

export function storedJobGroups(): string | null {
  try {
    return window.localStorage.getItem(groupFoldsKey('jobs'));
  } catch {
    return null;
  }
}
