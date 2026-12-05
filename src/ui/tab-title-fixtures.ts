import { fireEvent, render, screen } from '@testing-library/react';
import {
  Fragment,
  type ReactElement,
  type ReactNode,
  createElement,
} from 'react';
import { MemoryRouter, Outlet, useNavigate } from 'react-router';
import { App, type AppProps } from './App.tsx';
import { loaders } from './app-fixtures.ts';
import { factoryLoaderOf, factoryResponse } from './factory-fixtures.ts';
import { exportFeature } from './feature-detail-fixtures.ts';
import {
  collectionLoaderOf,
  collectionResponse,
  refresherOf,
} from './git-host-fixtures.ts';
import { countsOf, jobsLoaderOf, someJobs } from './jobs-fixtures.ts';
import { Layout } from './Layout.tsx';
import { memoryDataRouter } from './story-router.ts';

export const STALE_TITLE = 'Stale title';
export const FEATURE_PROJECT = exportFeature.project;
export const FEATURE_PATH = `/features/52?project=${FEATURE_PROJECT}`;

export interface TestPage {
  path: string;
  element: ReactNode;
}

function Go({ to }: { to: string | number }): ReactElement {
  const navigate = useNavigate();
  return createElement(
    'button',
    {
      type: 'button',
      onClick: () => {
        void (typeof to === 'number' ? navigate(to) : navigate(to));
      },
    },
    `Go ${String(to)}`,
  );
}

function links(targets: readonly (string | number)[]): ReactElement[] {
  return targets.map((to) => createElement(Go, { key: String(to), to }));
}

export function go(to: string | number): void {
  fireEvent.click(screen.getByRole('button', { name: `Go ${String(to)}` }));
}

export function held<T>(): {
  promise: Promise<T>;
  release: (value: T) => void;
} {
  let release: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    release = done;
  });
  return { promise, release };
}

export function renderInLayout(
  entry: string,
  pages: TestPage[],
  targets: (string | number)[] = [],
): void {
  render(
    memoryDataRouter(entry, [
      {
        element: createElement(
          Fragment,
          null,
          createElement(Outlet),
          ...links(targets),
        ),
        children: [
          {
            element: createElement(Layout, {
              loadFactory: factoryLoaderOf(factoryResponse()),
              loadCollection: collectionLoaderOf(collectionResponse()),
              refreshCollection: refresherOf(collectionResponse()),
            }),
            children: pages,
          },
        ],
      },
    ]),
  );
}

export function renderApp(entry: string, props: Partial<AppProps> = {}): void {
  render(
    createElement(
      MemoryRouter,
      { initialEntries: [entry] },
      createElement(App, {
        ...loaders,
        loadJobs: jobsLoaderOf(countsOf(someJobs)),
        ...props,
      }),
      ...links(['/features', FEATURE_PATH, '/jobs', '/nowhere', -1]),
    ),
  );
}

export function answersAfterGate<T>(
  first: T,
  later: T,
): { load: () => Promise<T>; open: () => void } {
  const gate = held<undefined>();
  let calls = 0;
  return {
    load: async () => {
      calls += 1;
      if (calls === 1) return first;
      await gate.promise;
      return later;
    },
    open: () => {
      gate.release(undefined);
    },
  };
}
