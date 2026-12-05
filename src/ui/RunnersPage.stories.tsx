import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, within } from 'storybook/test';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import {
  RUNNERS_NOW,
  RUNNERS_ORIGIN,
  agentlessRunner,
  onlineRunner,
  pendingRunners,
  quietRunner,
  removeAnswer,
  runnersLoaderOf,
  runnersResponse,
  someRunners,
} from './runners-fixtures.ts';
import { RunnersPage } from './RunnersPage.tsx';

const meta = {
  component: RunnersPage,
  args: {
    loadRunners: runnersLoaderOf(runnersResponse(someRunners)),
    removeRunner: fn(removeAnswer({ status: 'removed' })),
    manager: true,
    origin: RUNNERS_ORIGIN,
    now: RUNNERS_NOW,
  },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/runners']}>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof RunnersPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function rowTexts(canvasElement: HTMLElement): string[][] {
  return [...canvasElement.querySelectorAll('tbody tr')].map((row) =>
    [...row.children].map((cell) => cell.textContent),
  );
}

const ROWS = [
  [
    'build-box',
    'Ada',
    'OnlineLast seen just now',
    'Claude CodeCodex',
    'gpulinux',
    'All projects',
    '2 / 4',
    '2.2.0',
    '',
  ],
  [
    'ci-vm',
    'Grace',
    'OnlineLast seen just now',
    'Claude Code',
    '',
    'All projects',
    '2 / 1',
    '2.3.0',
    '',
  ],
  [
    'old-box',
    'Ada',
    'Not respondingLast seen 3 h ago',
    'Claude Code',
    '',
    'All projects',
    '0 / 2',
    '2.2.0',
    'Remove',
  ],
  [
    'spare-vm',
    'Grace',
    'Not respondingLast seen 2 d ago',
    'None',
    '',
    'All projects',
    '0 / 2',
    '2.2.0',
    'Remove',
  ],
  [
    'stuck-vm',
    'Ada',
    'Not respondingLast seen 5 min ago',
    'Claude Code',
    '',
    'All projects',
    '1 / 2',
    '2.2.0',
    '',
  ],
];

export const Loading: Story = {
  args: { loadRunners: pendingRunners() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Runners' }),
    ).toBeVisible();
    await expect(canvas.getByText('Loading…')).toBeVisible();
    await expect(
      canvasElement.querySelector('.fd-page-summary[aria-hidden="true"]'),
    ).not.toBeNull();
    await expect(canvas.queryByRole('table')).toBeNull();
  },
};

export const Empty: Story = {
  args: { loadRunners: runnersLoaderOf(runnersResponse([])) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByRole('region', { name: 'No runner yet.' });
    await expect(canvas.getByText('0 online · 0 runners')).toBeVisible();
    await expect(empty).toHaveTextContent(
      'Start one in a container or a virtual machine with:',
    );
    const commands = [...empty.querySelectorAll('code')].map(
      (code) => code.textContent,
    );
    await expect(commands).toEqual([
      `factorydeck login ${RUNNERS_ORIGIN}`,
      `factorydeck runner start ${RUNNERS_ORIGIN}`,
    ]);
    await expect(
      within(empty).getAllByRole('button', { name: /Copy/ }),
    ).toHaveLength(2);
    await expect(empty).toHaveTextContent(
      'Or run it in Docker: see Running a runner in Docker.',
    );
    const guide = within(empty).getByRole('link', {
      name: 'Running a runner in Docker',
    });
    await expect(guide).toHaveAttribute(
      'href',
      'https://github.com/CGSeb/factorydeck/blob/main/docs/runner.md',
    );
    await expect(guide).toHaveAttribute('target', '_blank');
    await expect(guide).toHaveAttribute('rel', 'noreferrer');
    await expect(canvas.queryByRole('table')).toBeNull();
  },
};

export const OnlineAndNotResponding: Story = {
  name: 'Online and not-responding runners',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole('table', { name: 'Runners' });
    await expect(canvas.getByText('2 online · 5 runners')).toBeVisible();
    await expect(
      [...table.querySelectorAll('thead th')].map((cell) => cell.textContent),
    ).toEqual([
      'Runner',
      'Account',
      'State',
      'Agents',
      'Labels',
      'Projects',
      'Slots',
      'Version',
      'Actions',
    ]);
    await expect(rowTexts(canvasElement)).toEqual(ROWS);
    const online = canvas.getAllByText('Online')[0];
    await expect(online).toHaveAttribute('data-tone', 'success');
    const quiet = canvas.getAllByText('Not responding')[0];
    await expect(quiet).toHaveAttribute('data-tone', 'neutral');
    const seen = table.querySelector('time[datetime="2026-03-12T07:00:00Z"]');
    await expect(seen?.getAttribute('title')).not.toBe('');
  },
};

export const OneRunner: Story = {
  args: { loadRunners: runnersLoaderOf(runnersResponse([quietRunner])) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Runners' });
    await expect(canvas.getByText('0 online · 1 runner')).toBeVisible();
  },
};

export const BusyRunner: Story = {
  name: 'A busy runner',
  args: { loadRunners: runnersLoaderOf(runnersResponse([onlineRunner])) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Runners' });
    await expect(rowTexts(canvasElement)[0]?.[6]).toBe('2 / 4');
    await expect(canvas.queryByRole('button', { name: /^Remove/ })).toBeNull();
  },
};

export const WithoutAgents: Story = {
  name: 'A runner without agents',
  args: { loadRunners: runnersLoaderOf(runnersResponse([agentlessRunner])) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Runners' });
    await expect(rowTexts(canvasElement)[0]?.[3]).toBe('None');
    await expect(rowTexts(canvasElement)[0]?.[4]).toBe('');
  },
};

export const DevView: Story = {
  name: "A dev's view without Remove",
  args: { manager: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole('table', { name: 'Runners' });
    await expect(table.querySelectorAll('thead th')).toHaveLength(8);
    await expect(canvas.queryByRole('button', { name: /^Remove/ })).toBeNull();
  },
};

export const LoadError: Story = {
  args: {
    loadRunners: runnersLoaderOf({
      status: 'unreachable',
      refreshSeconds: 3600,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(UNREACHABLE_MESSAGE)).toBeVisible();
    await expect(canvas.queryByRole('table')).toBeNull();
  },
};
