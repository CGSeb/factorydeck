import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { expect, userEvent, within } from 'storybook/test';
import { factoryLoaderOf, factoryResponse } from './factory-fixtures.ts';
import {
  collectionLoaderOf,
  collectionResponse,
  refresherOf,
} from './git-host-fixtures.ts';
import { Layout } from './Layout.tsx';
import { optionsOf } from './project-fixtures.ts';

const DASHBOARD_PATHS = [
  '/',
  '/features',
  '/features/52',
  '/bugs',
  '/bugs/7',
  '/stats',
  '/frictions',
  '/sessions',
  '/sessions/abc',
  '/skills',
  '/skills/write-spec',
  '/roles',
];

const OPEN_PATHS = [
  '/team',
  '/projects',
  '/projects/example-app',
  '/account/cli',
  '/jobs',
  '/runners',
];

function Walk(): ReactElement {
  const navigate = useNavigate();
  return (
    <>
      {[...DASHBOARD_PATHS, ...OPEN_PATHS].map((path) => (
        <button
          key={path}
          type="button"
          onClick={() => void navigate(`${path}?project=example-app`)}
        >
          Open {path}
        </button>
      ))}
    </>
  );
}

const meta = {
  component: Layout,
  args: {
    loadFactory: factoryLoaderOf(
      factoryResponse(false, optionsOf(['/home/dev/example-app'])),
    ),
    loadCollection: collectionLoaderOf(collectionResponse(null)),
    refreshCollection: refresherOf(collectionResponse()),
  },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/']}>
        <Walk />
        <Routes>
          <Route element={<Story />}>
            {[...DASHBOARD_PATHS, ...OPEN_PATHS].map((path) => (
              <Route
                key={path}
                path={path}
                element={<p>Content of {path}</p>}
              />
            ))}
          </Route>
        </Routes>
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof Layout>;

export default meta;

type Story = StoryObj<typeof meta>;

export const OnlyAllowedPagesShowTheirContent: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const welcome = { name: 'Connect your machine' };
    await canvas.findByRole('heading', welcome);
    for (const path of DASHBOARD_PATHS) {
      await userEvent.click(
        canvas.getByRole('button', { name: `Open ${path}` }),
      );
      await expect(canvas.getByRole('heading', welcome)).toBeVisible();
      await expect(canvas.queryByText(/^Content of/)).toBeNull();
      await expect(canvas.queryByRole('combobox')).toBeNull();
    }
    for (const path of OPEN_PATHS) {
      await userEvent.click(
        canvas.getByRole('button', { name: `Open ${path}` }),
      );
      await expect(canvas.getByText(`Content of ${path}`)).toBeVisible();
      await expect(canvas.queryByRole('heading', welcome)).toBeNull();
      await expect(canvas.queryByRole('combobox')).toBeNull();
    }
  },
};
