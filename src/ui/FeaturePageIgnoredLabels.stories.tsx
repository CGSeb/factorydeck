import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, within } from 'storybook/test';
import { featureLoaderOf } from './feature-detail-fixtures.ts';
import { FeaturePage } from './FeaturePage.tsx';
import {
  IGNORED_TITLE,
  ignoringFeature,
  notIgnoringFeature,
} from './ignored-labels-fixtures.ts';

const meta = {
  title: 'FeaturePage/IgnoredLabels',
  component: FeaturePage,
  args: { loadFeature: featureLoaderOf([ignoringFeature, notIgnoringFeature]) },
  decorators: [
    (Story, { parameters }) => (
      <MemoryRouter initialEntries={[String(parameters['entry'])]}>
        <Routes>
          <Route path="/features/:reference" element={<Story />} />
        </Routes>
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof FeaturePage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithIgnoredLabels: Story = {
  parameters: {
    entry: '/features/ENG-81?project=%2Fhome%2Fdev%2Fexample-app&period=all',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: /Saved views/ });
    const term = canvas.getByText('Ignored labels', { selector: 'dt' });
    const value = term.nextElementSibling;
    await expect(value).toHaveTextContent('Ready for agent, in progress');
    await expect(value?.querySelector('span')).toHaveAttribute(
      'title',
      IGNORED_TITLE,
    );
    await expect(
      term.previousElementSibling?.previousElementSibling,
    ).toHaveTextContent('Labels');
    await expect(term.nextElementSibling?.nextElementSibling).toHaveTextContent(
      'Blocked by',
    );
  },
};

export const WithoutIgnoredLabels: Story = {
  parameters: {
    entry: '/features/ENG-82?project=%2Fhome%2Fdev%2Fexample-app&period=all',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: /Shared views/ });
    await expect(canvas.queryByText('Ignored labels')).toBeNull();
  },
};
