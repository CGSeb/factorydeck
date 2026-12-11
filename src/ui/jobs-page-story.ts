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

export function groupHeaders(root: HTMLElement): (string | null)[] {
  return within(root)
    .getAllByRole('heading', { level: 2 })
    .map((heading) => {
      const note = heading.querySelector('.fd-jobs-group-note');
      return heading.textContent.replace(note?.textContent ?? '', '');
    });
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

export function groupHeading(root: HTMLElement, name: RegExp): HTMLElement {
  const heading = within(root)
    .getAllByRole('heading', { level: 2 })
    .find((item) => name.test(item.textContent));
  if (heading === undefined)
    throw new Error(`No group heading ${String(name)}`);
  return heading;
}

export function groupButton(root: HTMLElement, name: RegExp): HTMLElement {
  return within(groupHeading(root, name)).getByRole('button');
}

export function jobStates(root: HTMLElement): (string | null)[] {
  return [...root.querySelectorAll('.fd-jobs-group [data-tone]')].map(
    (badge) => badge.textContent,
  );
}

export function jobCards(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('article.fd-job-card')];
}

export function storedJobGroups(): string | null {
  try {
    return window.localStorage.getItem(groupFoldsKey('jobs'));
  } catch {
    return null;
  }
}
