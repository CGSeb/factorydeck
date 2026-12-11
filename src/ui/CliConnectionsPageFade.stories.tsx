import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import {
  CONNECTIONS_NOW,
  DEMO_ORIGIN,
  connectionsLoaderOf,
  connectionsResponse,
  disconnectAnswer,
  someConnections,
} from './cli-connections-fixtures.ts';
import { CliConnectionsPage } from './CliConnectionsPage.tsx';
import { heldMotionTimer } from './components/motion-timer.ts';
import { heldMotionFrame } from './components/story-motion.ts';

const meta = {
  component: CliConnectionsPage,
  title: 'CliConnectionsPage/Fade',
  args: {
    loadCliConnections: connectionsLoaderOf(
      connectionsResponse(someConnections.slice(0, 1)),
    ),
    disconnectCliConnection: fn(disconnectAnswer({ status: 'disconnected' })),
    origin: DEMO_ORIGIN,
    now: CONNECTIONS_NOW,
  },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/account/cli']}>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof CliConnectionsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

const GUIDE = 'Connect a machine';

async function askToDisconnect(
  canvasElement: HTMLElement,
): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  await userEvent.click(
    await canvas.findByRole('button', { name: 'Disconnect ada-laptop' }),
  );
  return canvas.getByRole('dialog', { name: 'Disconnect ada-laptop?' });
}

const lastFade = heldMotionTimer();

export const DisconnectedLastFades: Story = {
  name: 'The last machine fades out before the guide fades in',
  decorators: [heldMotionFrame(lastFade)],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'CLI connections' });
    lastFade.release();
    const dialog = await askToDisconnect(canvasElement);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Disconnect' }),
    );
    await waitFor(() => expect(canvas.getByText('0 machines')).toBeVisible());
    const ghost = await waitFor(() => {
      const found = canvasElement.querySelector('tr[data-leaving]');
      if (found === null) throw new Error('No leaving row');
      return found;
    });
    await expect(ghost).toHaveAttribute('aria-hidden', 'true');
    await expect(ghost).toHaveAttribute('inert');
    await expect(canvas.queryByRole('region', { name: GUIDE })).toBeNull();
    lastFade.release();
    await expect(
      await canvas.findByRole('region', { name: GUIDE }),
    ).toBeVisible();
    await expect(canvasElement.querySelector('.fd-cli-empty')).toHaveClass(
      'fd-fade',
    );
    await expect(canvasElement.querySelector('tr[data-leaving]')).toBeNull();
  },
};
