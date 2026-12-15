import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import {
  apiFailure,
  appFailure,
  jiraFailure,
  linearFailure,
} from './git-host-fixtures.ts';
import { FactoryBanner } from './FactoryBanner.tsx';

const meta = {
  component: FactoryBanner,
} satisfies Meta<typeof FactoryBanner>;

export default meta;

type Story = StoryObj<typeof meta>;

export const CollectionErrors: Story = {
  args: { failures: [apiFailure, appFailure] },
  play: async ({ canvasElement }) => {
    const lines = within(canvasElement).getAllByRole('listitem');
    await expect(lines.map((line) => line.textContent)).toEqual([
      'Could not read GitLab for example-api: glab: 401 Unauthorized.',
      'Could not read GitHub for example-app: gh not found.',
    ]);
    await expect(
      within(canvasElement).getByText(/Could not read GitHub for example-app/),
    ).toHaveAttribute('title', '/home/dev/example-app');
    await expect(within(canvasElement).queryByRole('button')).toBeNull();
  },
};

export const LinearError: Story = {
  name: 'Linear error',
  args: { failures: [linearFailure, appFailure] },
  play: async ({ canvasElement }) => {
    const lines = within(canvasElement).getAllByRole('listitem');
    await expect(lines.map((line) => line.textContent)).toEqual([
      "Could not read Linear for example-shop: Linear refused the project's API key.",
      'Could not read GitHub for example-app: gh not found.',
    ]);
  },
};

export const JiraError: Story = {
  name: 'Jira error',
  args: { failures: [jiraFailure, appFailure] },
  play: async ({ canvasElement }) => {
    const lines = within(canvasElement).getAllByRole('listitem');
    await expect(lines.map((line) => line.textContent)).toEqual([
      "Could not read Jira for example-desk: Jira refused the connection's email and API token.",
      'Could not read GitHub for example-app: gh not found.',
    ]);
  },
};

export const MissingTokens: Story = {
  args: {
    failures: [appFailure],
    missingTokens: [
      { project: 'example-api', name: 'example-api' },
      { project: 'shop-web', name: 'Shop web' },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const lines = canvas.getAllByRole('listitem');
    await expect(lines.map((line) => line.textContent)).toEqual([
      'Could not read GitHub for example-app: gh not found.',
      'No git host token for example-api: set one in its settings.',
      'No git host token for Shop web: set one in its settings.',
    ]);
    await expect(
      canvas.getByRole('link', { name: 'Shop web' }),
    ).toHaveAttribute('href', '/projects/shop-web/integrations');
  },
};
