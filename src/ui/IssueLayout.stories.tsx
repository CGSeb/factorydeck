import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import { APP } from './feature-fixtures.ts';
import { IssueBackLink, IssueFirstLoad } from './IssueLayout.tsx';

const meta = {
  title: 'IssueLayout',
  component: IssueFirstLoad,
  args: {
    kind: 'feature',
    period: '7d',
    onPeriod: () => undefined,
    project: APP,
    reference: '52',
  },
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof IssueFirstLoad>;

export default meta;

type Story = StoryObj<typeof meta>;

export const FirstLoad: Story = {
  name: 'First load of a feature',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('link', { name: '← Features' }),
    ).toHaveAttribute(
      'href',
      `/features?period=7d&project=${encodeURIComponent(APP)}`,
    );
    await expect(
      canvas.getByRole('heading', { level: 1, name: '#52' }),
    ).toBeVisible();
    await expect(
      canvas.getAllByRole('status', { name: 'Loading' }),
    ).toHaveLength(3);
    await expect(
      canvasElement.querySelectorAll('.fd-timeline-skeleton-step'),
    ).toHaveLength(3);
  },
};

export const FirstLoadOfABug: Story = {
  name: 'First load of a bug',
  args: { kind: 'bug', reference: 'ENG-7' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: '← Bugs' })).toHaveAttribute(
      'href',
      `/bugs?period=7d&project=${encodeURIComponent(APP)}`,
    );
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'ENG-7' }),
    ).toBeVisible();
    await expect(
      canvasElement.querySelector('.fd-page-summary .fd-skeleton-shape'),
    ).not.toBeNull();
    await expect(
      canvas.queryByRole('navigation', { name: 'Versions' }),
    ).toBeNull();
    await expect(
      canvasElement.querySelectorAll('.fd-timeline-skeleton-step'),
    ).toHaveLength(4);
    const aside = canvasElement.querySelector('.fd-split .fd-aside');
    await expect(aside?.querySelectorAll('.fd-skeleton-row')).toHaveLength(3);
    await expect(aside?.querySelectorAll('.fd-skeleton-card')).toHaveLength(1);
    await expect(aside?.querySelector('.fd-skeleton')?.children).toHaveLength(
      4,
    );
  },
};

export const BackLinkLoaded: Story = {
  name: 'Back link once loaded',
  render: () => (
    <IssueBackLink
      kind="bug"
      period="all"
      project={APP}
      projectName="Example App"
    />
  ),
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('link', { name: '← Example App bugs' }),
    ).toHaveAttribute(
      'href',
      `/bugs?period=all&project=${encodeURIComponent(APP)}`,
    );
  },
};
