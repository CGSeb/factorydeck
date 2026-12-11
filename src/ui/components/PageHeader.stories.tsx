import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import { FilterPills } from './FilterPills.tsx';
import { PageHeader } from './PageHeader.tsx';
import { PeriodPills } from './PeriodPills.tsx';
import { reducedMotionFrame } from './story-motion.ts';
import { TokenAmount } from './TokenAmount.tsx';

const meta = {
  component: PageHeader,
  args: { title: 'Features' },
  decorators: [
    (Story) => (
      <div style={{ padding: 16, background: 'var(--fd-page)' }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PageHeader>;

export default meta;

type Story = StoryObj<typeof meta>;

const pills = <PeriodPills value="7d" onChange={fn()} />;

export const Plain: Story = {
  args: { summary: '12 features · 4 in review' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Features' }),
    ).toBeInTheDocument();
    await expect(canvas.getByText('12 features · 4 in review')).toBeVisible();
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};

export const WithBackLink: Story = {
  args: {
    title: '042 · Export to CSV',
    back: { label: 'Features', href: '/features' },
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('link', { name: '← Features' }),
    ).toHaveAttribute('href', '/features');
  },
};

export const HeadlineWithTokenAmount: Story = {
  args: {
    variant: 'headline',
    title: (
      <>
        <TokenAmount
          counts={{
            input: 1_200,
            output: 950,
            cacheRead: 41_800_000,
            cacheWrite: 320_000,
          }}
          costUsd={27.4}
        />{' '}
        tokens this week
      </>
    ),
    summary: '$27.40 across 3 projects',
  },
  play: async ({ canvasElement }) => {
    const heading = within(canvasElement).getByRole('heading', { level: 1 });
    await expect(within(heading).getByText('42.1M')).toBeVisible();
    await expect(heading).toHaveTextContent(/tokens this week$/);
  },
};

export const WithPeriodPills: Story = {
  args: { summary: '12 features · 4 in review', slot: pills },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('group', { name: 'Period' }),
    ).toBeInTheDocument();
  },
};

export const Narrow: Story = {
  args: {
    summary: '12 features · 4 in review',
    back: { label: 'Overview', href: '/' },
    slot: pills,
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 360 }}>
        <Story />
      </div>
    ),
  ],
};

export const PendingSummary: Story = {
  args: { pending: true, slot: pills },
  play: async ({ canvasElement }) => {
    const summary = canvasElement.querySelector('.fd-page-summary');
    await expect(summary).toHaveAttribute('aria-hidden', 'true');
    await expect(summary?.textContent).toBe(' ');
  },
};

export const NotStickyWithoutSlot: Story = {
  args: { summary: '12 features · 4 in review' },
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.querySelector('.fd-page-header'),
    ).toHaveAttribute('data-sticky', 'false');
  },
};

export const StickyWithControls: Story = {
  args: {
    summary: '24 frictions · 3.1 per 100 API calls',
    slot: pills,
    controls: (
      <FilterPills
        label="Kind"
        options={[
          { value: 'all', label: 'All', count: 24 },
          { value: 'tool-error', label: 'Tool errors', count: 20 },
          { value: 'stop-blocked', label: 'Stop blocked', count: 4 },
        ]}
        value="all"
        onChange={fn()}
      />
    ),
  },
  decorators: [
    (Story) => (
      <div style={{ height: 240, overflowY: 'auto' }}>
        <Story />
        <div style={{ height: 800 }} />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const header = canvasElement.querySelector('.fd-page-header');
    await expect(header).toHaveAttribute('data-sticky', 'true');
    await expect(
      within(canvasElement).getByRole('group', { name: 'Kind' }),
    ).toBeInTheDocument();
  },
};

const kindSwitch = (
  <FilterPills
    label="Kind"
    options={[
      { value: 'all', label: 'All', count: 25 },
      { value: 'feature', label: 'Features', count: 20 },
      { value: 'bug', label: 'Bugs', count: 5 },
    ]}
    value="all"
    onChange={fn()}
  />
);

function line(canvasElement: HTMLElement): Element | null {
  return canvasElement.querySelector('.fd-reload-line');
}

export const CardWithEverySlot: Story = {
  args: {
    summary: '25 issues · 14 merged',
    back: { label: 'Overview', href: '/' },
    slot: pills,
    controls: kindSwitch,
  },
  play: async ({ canvasElement }) => {
    const header = canvasElement.querySelector('.fd-page-header');
    await expect(header?.firstElementChild).toHaveClass('fd-back');
    await expect(
      canvasElement.querySelector('.fd-page-header-controls'),
    ).toBeInTheDocument();
    await expect(line(canvasElement)).toBeNull();
  },
};

export const CardWithoutBackLink: Story = {
  args: { summary: '25 issues · 14 merged', slot: pills, controls: kindSwitch },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('link')).toBeNull();
    await expect(
      canvasElement.querySelector('.fd-page-header')?.firstElementChild,
    ).toHaveClass('fd-page-header-row');
  },
};

export const EmptySlots: Story = {
  args: { summary: '3 runners' },
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.querySelector('.fd-page-header-slot'),
    ).toBeNull();
    await expect(
      canvasElement.querySelector('.fd-page-header-controls'),
    ).toBeNull();
  },
};

export const Reloading: Story = {
  args: {
    summary: '25 issues · 14 merged',
    slot: pills,
    controls: kindSwitch,
    reloading: true,
  },
  play: async ({ canvasElement }) => {
    await expect(line(canvasElement)).toHaveAttribute('aria-hidden', 'true');
    await expect(
      canvasElement.querySelectorAll('.fd-reload-line'),
    ).toHaveLength(1);
  },
};

export const Settled: Story = {
  args: {
    summary: '25 issues · 14 merged',
    slot: pills,
    controls: kindSwitch,
    reloading: false,
  },
  play: async ({ canvasElement }) => {
    await expect(line(canvasElement)).toBeNull();
  },
};

export const PendingAndReloading: Story = {
  args: { pending: true, slot: pills, reloading: true },
};

export const DarkReloading: Story = {
  args: {
    summary: '25 issues · 14 merged',
    back: { label: 'Skills', href: '/stats/skills' },
    slot: pills,
    controls: kindSwitch,
    reloading: true,
  },
  globals: { theme: 'dark' },
};

export const LightReloading: Story = {
  args: {
    summary: '25 issues · 14 merged',
    back: { label: 'Skills', href: '/stats/skills' },
    slot: pills,
    controls: kindSwitch,
    reloading: true,
  },
  globals: { theme: 'light' },
};

export const ReducedMotionReloading: Story = {
  args: { summary: '25 issues · 14 merged', slot: pills, reloading: true },
  decorators: [reducedMotionFrame],
};

export const WithBody: Story = {
  name: 'With a body, not sticky',
  args: {
    title: 'Build Sample issue (#12)',
    summary: 'Claude Code · Demo · started by Ana · 12 min ago',
    slot: <button type="button">Cancel</button>,
    children: <p style={{ margin: 0 }}>Body of the header card</p>,
  },
  play: async ({ canvasElement }) => {
    const header = canvasElement.querySelector<HTMLElement>('.fd-page-header');
    await expect(header).toHaveAttribute('data-sticky', 'false');
    await expect(
      within(header ?? canvasElement).getByText('Body of the header card'),
    ).toBeVisible();
  },
};
