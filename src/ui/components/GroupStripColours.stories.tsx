import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import { GroupStrip, type GroupStripProps } from './GroupStrip.tsx';
import { cellOf } from './group-strip-story.ts';

const meta = {
  component: GroupStrip,
  args: { label: 'Stages', value: null, onChange: fn(), items: [] },
} satisfies Meta<typeof GroupStrip<string>>;

export default meta;

type Story = StoryObj<typeof meta>;

const SESSION_GROUPS: GroupStripProps<string>['items'] = [
  {
    group: 'working',
    label: 'Working',
    marker: { color: 'var(--fd-stage-working)' },
    count: 2,
  },
  {
    group: 'waiting',
    label: 'Waiting for you',
    marker: { color: 'var(--fd-stage-review)' },
    count: 1,
  },
  {
    group: 'inactive',
    label: 'Inactive',
    marker: { color: 'var(--fd-stage-ready)' },
    count: 5,
  },
];

const COLOUR_JOB_GROUPS: GroupStripProps<string>['items'] = [
  {
    group: 'queued',
    label: 'Queued',
    marker: { stage: 'in-review' },
    count: 1,
  },
  {
    group: 'running',
    label: 'Running',
    marker: { stage: 'working' },
    count: 2,
  },
  {
    group: 'ended',
    label: 'Ended',
    marker: { color: 'var(--fd-muted)' },
    count: 7,
    note: '5 finished · 1 failed · 1 cancelled',
  },
];

export const SessionColourMarkers: Story = {
  name: 'Colour markers (Sessions)',
  args: { label: 'States', items: SESSION_GROUPS, value: 'waiting' },
  play: async ({ canvasElement }) => {
    const inactive = cellOf(canvasElement, 'Inactive 5').style;
    await expect(inactive.getPropertyValue('--fd-fill')).toBe(
      'var(--fd-stage-ready)',
    );
    for (const theme of ['light', 'dark']) {
      for (const fill of ['ink', 'hover-ink', 'dim-ink']) {
        await expect(
          inactive.getPropertyValue(`--fd-fill-${fill}-${theme}`),
        ).toMatch(/^#[\da-f]{6}$/);
      }
    }
    await expect(
      canvasElement.querySelectorAll('.fd-group-strip [aria-hidden="true"]'),
    ).toHaveLength(0);
  },
};

export const SessionColourMarkersDark: Story = {
  ...SessionColourMarkers,
  name: 'Colour markers (Sessions), dark',
  globals: { theme: 'dark' },
};

export const JobColourMarkers: Story = {
  name: 'Colour markers (Jobs)',
  args: { label: 'States', items: COLOUR_JOB_GROUPS, value: 'running' },
  play: async ({ canvasElement }) => {
    await expect(
      cellOf(canvasElement, 'Ended 7').style.getPropertyValue('--fd-fill'),
    ).toBe('var(--fd-muted)');
    await expect(
      within(canvasElement).getByText('5 finished · 1 failed · 1 cancelled'),
    ).toBeVisible();
  },
};

export const JobColourMarkersDark: Story = {
  ...JobColourMarkers,
  name: 'Colour markers (Jobs), dark',
  globals: { theme: 'dark' },
};
