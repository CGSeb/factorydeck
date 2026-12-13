import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { endingEvents } from './job-fixtures.ts';
import { JobOutput } from './JobOutput.tsx';

const meta = {
  component: JobOutput,
  args: {
    lines: endingEvents,
    dropped: 0,
    total: endingEvents.length,
    empty: undefined,
    ended: true,
    labelledBy: 'output-heading',
  },
  decorators: [
    (Story) => (
      <section aria-labelledby="output-heading">
        <h2 id="output-heading">Output</h2>
        <Story />
      </section>
    ),
  ],
} satisfies Meta<typeof JobOutput>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Lines: Story = {
  play: async ({ canvasElement }) => {
    const log = within(canvasElement).getByRole('log', { name: 'Output' });
    await expect(log).toHaveAttribute('tabindex', '0');
    await expect(log).toHaveAttribute('aria-live', 'off');
    const kinds = [...log.querySelectorAll('.fd-job-line')].map((line) =>
      line.getAttribute('data-kind'),
    );
    await expect(kinds).toEqual([
      'notice',
      'text',
      'action',
      'action',
      'text',
      'action',
      'failure',
      'summary',
    ]);
    await expect(log.querySelector('time')?.getAttribute('title')).toMatch(
      /^12 Mar, \d\d:\d1:06$/,
    );
  },
};

export const EarlierLinesHidden: Story = {
  args: { dropped: 1234, total: 1234 + endingEvents.length },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('1,234 earlier lines not shown.'),
    ).toBeVisible();
  },
};

export const NoOutputYet: Story = {
  args: { lines: [], total: 0, empty: 'No output yet.', ended: false },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('No output yet.'),
    ).toBeVisible();
    await expect(
      within(canvasElement).getByRole('navigation', { name: 'Steps' }),
    ).toHaveTextContent('No steps yet.');
  },
};

export const NoOutput: Story = {
  args: { lines: [], total: 0, empty: 'No output.' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('navigation', { name: 'Steps' }),
    ).toHaveTextContent('No steps.');
  },
};

export const OutputLoading: Story = {
  args: { lines: [], total: 0, empty: undefined, ended: false },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByRole('navigation', { name: 'Steps' }),
    ).toBeNull();
    await expect(
      canvasElement.querySelector('.fd-job-steps-space'),
    ).not.toBeNull();
  },
};
