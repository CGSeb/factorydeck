import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, within } from 'storybook/test';
import { featureLoaderOf } from './feature-detail-fixtures.ts';
import { FeaturePage } from './FeaturePage.tsx';
import { idleFeature } from './without-sessions-fixtures.ts';

const meta = {
  title: 'FeaturePage/Header',
  component: FeaturePage,
  args: { loadFeature: featureLoaderOf() },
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

const LONG_TITLE =
  'Explain on the overview why a feature waited for a person before it could be merged';

export const LongTitle: Story = {
  args: {
    loadFeature: featureLoaderOf([
      {
        ...idleFeature,
        number: 75,
        reference: '75',
        issue: {
          status: 'found',
          title: LONG_TITLE,
          url: 'https://github.com/example-org/example-app/issues/75',
        },
      },
    ]),
  },
  parameters: {
    entry: '/features/75?project=%2Fhome%2Fdev%2Fexample-app&period=all',
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 360 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = await canvas.findByRole('heading', {
      name: `${LONG_TITLE} (#75)`,
    });
    await expect(heading.querySelector('.fd-issue-number')).toHaveTextContent(
      /^\(#75\)$/,
    );
    await expect(
      canvas.getByRole('link', { name: LONG_TITLE }),
    ).toHaveAttribute(
      'href',
      'https://github.com/example-org/example-app/issues/75',
    );
  },
};

export const IssueUnknownToHost: Story = {
  name: 'Issue unknown to the git host',
  args: {
    loadFeature: featureLoaderOf([
      {
        ...idleFeature,
        number: 74,
        reference: '74',
        issue: { status: 'not-found' },
      },
    ]),
  },
  parameters: {
    entry: '/features/74?project=%2Fhome%2Fdev%2Fexample-app&period=all',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = await canvas.findByRole('heading', {
      name: '#74 (not found)',
    });
    await expect(heading.querySelector('.fd-issue-number')).toHaveTextContent(
      /^#74$/,
    );
    await expect(within(heading).queryByRole('link')).toBeNull();
  },
};

export const KeyReference: Story = {
  name: 'Key reference',
  args: {
    loadFeature: featureLoaderOf([
      {
        ...idleFeature,
        number: null,
        reference: 'ENG-123',
        issue: { status: 'not-collected' },
        kind: null,
        detail: null,
        blockedBy: [],
        assignees: [],
        milestone: null,
      },
    ]),
  },
  parameters: {
    entry: '/features/ENG-123?project=%2Fhome%2Fdev%2Fexample-app&period=all',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = await canvas.findByRole('heading', { name: 'ENG-123' });
    await expect(heading.querySelector('.fd-issue-number')).toHaveTextContent(
      /^ENG-123$/,
    );
    await expect(canvas.queryByText(/not found|#ENG/)).toBeNull();
  },
};
