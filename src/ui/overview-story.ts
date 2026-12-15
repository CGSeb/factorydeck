import type { Decorator } from '@storybook/react-vite';
import { type ReactElement, createElement } from 'react';
import { MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { STAGE_PICKER_LABEL } from './components/StagePicker.tsx';
import type { LayoutOutletContext } from './layout-outlet.ts';
import type { RunningJobs } from './sidebar-api.ts';
import { featuresLoaderOf } from './feature-fixtures.ts';
import {
  fixedLoader,
  okResponse,
  todayOverview,
  weekOverview,
} from './fixtures.ts';
import { flowLoaderOf } from './flow-fixtures.ts';
import type { OverviewPageProps } from './OverviewPage.tsx';
import { fullBoardFeatures } from './overview-fixtures.ts';
import { rolesLoader, someRoles } from './role-fixtures.ts';
import { autonomyLoaderOf, qualityLoaderOf } from './stats-fixtures.ts';
import { waitingLoaderOf } from './waiting-fixtures.ts';
import { never } from './never.ts';

export const UNREACHABLE = {
  status: 'unreachable',
  refreshSeconds: 3600,
} as const;

export const UNREACHABLE_TEXT = 'Database unreachable. Try again in a moment.';

export const pending = (): Promise<undefined> => never();

export const overviewArgs: OverviewPageProps = {
  loadOverview: fixedLoader((period) =>
    okResponse(period === 'today' ? todayOverview : weekOverview),
  ),
  loadFeatures: featuresLoaderOf(fullBoardFeatures),
  loadRoles: rolesLoader(someRoles),
  loadAutonomy: autonomyLoaderOf(),
  loadQuality: qualityLoaderOf(),
  loadFlow: flowLoaderOf(),
  loadWaiting: waitingLoaderOf(),
  now: new Date('2026-01-07T09:13:00.000Z'),
};

function Location(): ReactElement {
  const { pathname, search } = useLocation();
  return createElement(
    'output',
    { 'aria-label': 'Address' },
    `${pathname}${search}`,
  );
}

function ignore(): void {
  return undefined;
}

function runningJobsOf(value: unknown): RunningJobs | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  if (!('running' in value) || typeof value.running !== 'number') {
    return undefined;
  }
  const project =
    'project' in value && typeof value.project === 'string'
      ? value.project
      : undefined;
  return { project, running: value.running };
}

function LayoutContext({
  runningJobs,
}: {
  runningJobs: RunningJobs | undefined;
}): ReactElement {
  const context: LayoutOutletContext = {
    projectAdded: ignore,
    projectRemoved: ignore,
    tokenRemoved: ignore,
    runningJobs,
  };
  return createElement(Outlet, { context });
}

export const overviewRouter: Decorator = (Story, { parameters }) =>
  createElement(
    MemoryRouter,
    {
      initialEntries: [
        typeof parameters['entry'] === 'string'
          ? parameters['entry']
          : '/?period=7d',
      ],
    },
    createElement(
      Routes,
      null,
      createElement(
        Route,
        {
          element: createElement(LayoutContext, {
            runningJobs: runningJobsOf(parameters['runningJobs']),
          }),
        },
        createElement(Route, { path: '*', element: createElement(Story) }),
      ),
    ),
    createElement(Location),
  );

export function address(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('status', { name: 'Address' });
}

export function section(canvasElement: HTMLElement, name: RegExp): HTMLElement {
  const heading = within(canvasElement).getByRole('heading', {
    level: 2,
    name,
  });
  const found = heading.closest('section');
  if (found === null) throw new Error(`No section ${String(name)}`);
  return found;
}

export function stageButton(
  canvasElement: HTMLElement,
  name: string,
): HTMLElement {
  return within(canvasElement).getByRole('button', {
    name: new RegExp(`^${name}, [\\d,]+ issues?$`),
  });
}

export async function findStrip(
  canvasElement: HTMLElement,
): Promise<HTMLElement> {
  return within(canvasElement).findByRole('group', {
    name: STAGE_PICKER_LABEL,
  });
}

export function headerCard(canvasElement: HTMLElement): HTMLElement {
  const header = canvasElement.querySelector<HTMLElement>('.fd-page-header');
  if (header === null) throw new Error('No header card');
  return header;
}

export function stagePanel(canvasElement: HTMLElement): HTMLElement {
  const panel = canvasElement.querySelector<HTMLElement>('.fd-overview-stage');
  if (panel === null) throw new Error('No stage panel');
  return panel;
}

export async function showStage(
  canvasElement: HTMLElement,
  name: string,
): Promise<HTMLElement> {
  await findStrip(canvasElement);
  const button = stageButton(canvasElement, name);
  if (button.getAttribute('aria-pressed') !== 'true') {
    await userEvent.click(button);
  }
  await waitFor(async () =>
    expect(
      within(stagePanel(canvasElement)).getByRole('heading', { level: 2 }),
    ).toHaveTextContent(name),
  );
  return stagePanel(canvasElement);
}

export function stripNames(canvasElement: HTMLElement): string[] {
  const strip = within(canvasElement).getByRole('group', {
    name: STAGE_PICKER_LABEL,
  });
  return within(strip)
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label') ?? '');
}

export function rowTitles(panel: HTMLElement): string[] {
  return Array.from(panel.querySelectorAll('article'), (row) =>
    (row.querySelector('.fd-issue-card-title')?.textContent ?? '').trim(),
  );
}

export function title(canvasElement: HTMLElement): Promise<HTMLElement> {
  return within(canvasElement).findByRole('heading', { level: 1 });
}

export async function headlineLoaded(
  canvasElement: HTMLElement,
): Promise<void> {
  await waitFor(async () =>
    expect(await title(canvasElement)).toHaveTextContent(/tokens$/),
  );
}
