import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import { IssueNumberLink } from './IssueNumberLink.tsx';

const meta = {
  title: 'IssueNumberLink',
  component: IssueNumberLink,
  args: {
    reference: '42',
    issue: {
      status: 'found',
      title: 'Sort the jobs',
      url: 'https://example.com/issues/42',
    },
    kind: 'feature',
    project: '/work/app',
    scope: { period: '7d' },
  },
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof IssueNumberLink>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithIssue: Story = {
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: '#42' });
    await expect(link).toHaveAttribute('title', 'Sort the jobs');
  },
};

export const WithoutWorkItem: Story = {
  args: { reference: null, issue: null, kind: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('link')).toBeNull();
    await expect(canvasElement).toHaveTextContent('—');
  },
};
