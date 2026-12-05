import type { Decorator } from '@storybook/react-vite';
import { type ReactElement, createElement } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { within } from 'storybook/test';
import { StatsLayout } from './StatsLayout.tsx';

function Location(): ReactElement {
  const { pathname, search } = useLocation();
  return createElement(
    'output',
    { 'aria-label': 'Address', 'data-path': pathname },
    search,
  );
}

function statsFrame(
  view: 'delivery' | 'skills' | 'jobs',
  entry: string,
): Decorator {
  return (Story, { parameters }) =>
    createElement(
      MemoryRouter,
      {
        initialEntries: [
          typeof parameters['entry'] === 'string' ? parameters['entry'] : entry,
        ],
      },
      createElement(
        Routes,
        null,
        createElement(
          Route,
          {
            path: '/stats',
            element: createElement(
              'div',
              null,
              createElement(StatsLayout),
              createElement(Location),
            ),
          },
          createElement(Route, {
            index: true,
            element: view === 'delivery' ? createElement(Story) : null,
          }),
          createElement(Route, {
            path: 'skills',
            element: view === 'skills' ? createElement(Story) : null,
          }),
          createElement(Route, {
            path: 'jobs',
            element: view === 'jobs' ? createElement(Story) : null,
          }),
        ),
        createElement(Route, {
          path: '/stats/skills/:name',
          element: createElement('p', null, 'Skill page'),
        }),
      ),
    );
}

export const statsRouter: Decorator = statsFrame(
  'delivery',
  '/stats?period=30d',
);

export const skillsRouter: Decorator = statsFrame(
  'skills',
  '/stats/skills?period=all',
);

export const AUTONOMY = '.fd-stats-autonomy';
export const QUALITY = '.fd-stats-quality';
export const FLOW = '.fd-stats-flow';
export const BUGS = '.fd-stats-bugs';

export function figureTexts(
  canvasElement: HTMLElement,
  selector: string,
  panel: string = AUTONOMY,
): string[] {
  return [
    ...canvasElement.querySelectorAll(`${panel} .fd-stats-figures > div`),
  ].map((figure) => figure.querySelector(selector)?.textContent ?? '');
}

export async function loaded(canvasElement: HTMLElement): Promise<void> {
  await within(canvasElement).findByRole('heading', {
    name: 'Merged without a person, by week',
  });
}

export async function qualityLoaded(canvasElement: HTMLElement): Promise<void> {
  await within(canvasElement).findByRole('heading', {
    name: 'Right the first time, by week',
  });
}

export function panelOf(canvasElement: HTMLElement, name: string): HTMLElement {
  const heading = within(canvasElement).getByRole('heading', {
    level: 2,
    name,
  });
  const section = heading.closest('section');
  if (section === null) throw new Error(`No panel ${name}`);
  return section;
}

export async function flowLoaded(canvasElement: HTMLElement): Promise<void> {
  await within(canvasElement).findByRole('heading', {
    name: 'Merged per week',
  });
}

export async function bugsLoaded(canvasElement: HTMLElement): Promise<void> {
  await within(canvasElement).findByRole('heading', {
    name: 'Bugs in delivered work, by week',
  });
}

export const jobsRouter: Decorator = statsFrame(
  'jobs',
  '/stats/jobs?period=30d',
);
