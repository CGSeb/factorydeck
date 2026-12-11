import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import { surfaceFrame } from './components/story-frame.ts';
import { waitingSession, workingSession } from './session-fixtures.ts';
import { SessionRow } from './SessionRow.tsx';

const meta = {
  component: SessionRow,
  decorators: [
    (Story) => (
      <MemoryRouter>
        <table aria-label="Sessions">
          <tbody>
            <Story />
          </tbody>
        </table>
      </MemoryRouter>
    ),
    surfaceFrame,
  ],
  args: {
    row: workingSession,
    filters: { period: '7d', project: undefined, state: undefined },
    colors: new Map([['/home/dev/example-app', 'var(--fd-info)']]),
    now: new Date(),
    showAgent: false,
    isWashed: () => false,
  },
} satisfies Meta<typeof SessionRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Working: Story = {
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', {
      name: 'Add the export button',
    });
    await expect(link.querySelector('.fd-pulse')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    await expect(
      canvasElement.querySelectorAll('[data-thread-part]'),
    ).toHaveLength(2);
  },
};

export const Waiting: Story = {
  args: { row: waitingSession },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('.fd-pulse')).toBeNull();
  },
};
