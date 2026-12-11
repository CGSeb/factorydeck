import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  listLoader,
  listResponse,
  sessionList,
  someSessions,
} from './session-fixtures.ts';
import type { LoadSessions, SessionFilters } from './sessions-api.ts';
import { SessionsPage } from './SessionsPage.tsx';
import {
  address,
  groupToggles,
  rowTexts,
  sessionsRouted,
  storedGroups,
  strip,
  stripTexts,
} from './sessions-story.ts';
import { heldAfterFirst, storyGate } from './story-gate.ts';

const meta = {
  component: SessionsPage,
  decorators: [sessionsRouted],
} satisfies Meta<typeof SessionsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

const stateAnswer = storyGate();

function slowStateLoader(): LoadSessions {
  stateAnswer.close();
  const load = listLoader(someSessions);
  return async (filters, limit) => {
    if (filters.state !== undefined) await stateAnswer.passed();
    return load(filters, limit);
  };
}

export const OneStateSelected: Story = {
  args: { loadSessions: slowStateLoader() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('3 sessions');
    const waiting = within(strip(canvasElement)).getByRole('button', {
      name: 'Waiting for you 1',
    });
    await userEvent.click(waiting);
    await expect(canvas.getByText('3 sessions')).toBeInTheDocument();
    await expect(canvas.queryByText('Loading…')).toBeNull();
    await expect(rowTexts(canvasElement)).toHaveLength(6);
    await expect(waiting).toHaveAttribute('aria-pressed', 'true');
    await expect(waiting).toHaveFocus();
    stateAnswer.open();
    await canvas.findByText('1 session');
    await expect(waiting).toHaveFocus();
    await expect(address(canvasElement)).toHaveTextContent(
      '?period=all&state=waiting',
    );
    await expect(stripTexts(canvasElement)).toEqual([
      'Working1',
      'Waiting for you1',
      'Inactive1',
    ]);
    await expect(rowTexts(canvasElement)).toEqual([
      'TitleProjectWork itemLast activityDurationTokens',
      'Waiting for you1',
      expect.stringMatching(/^b81e44d0/),
    ]);
    await expect(groupToggles(canvasElement)).toEqual([]);
    await userEvent.click(waiting);
    await canvas.findByText('3 sessions');
    await expect(waiting).toHaveAttribute('aria-pressed', 'false');
    await expect(address(canvasElement)).toHaveTextContent(/^\?period=all$/);
  },
};

export const InactiveSelected: Story = {
  args: { loadSessions: listLoader(someSessions) },
  parameters: { entry: '/sessions?period=all&state=inactive' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('1 session');
    await expect(
      within(strip(canvasElement)).getByRole('button', { pressed: true }),
    ).toHaveTextContent('Inactive1');
    await expect(groupToggles(canvasElement)).toEqual([]);
    await expect(
      canvas.getByRole('link', { name: 'Fix the flaky test' }),
    ).toBeVisible();
    await expect(storedGroups()).toBeNull();
  },
};

export const SelectedStateWithoutSession: Story = {
  args: { loadSessions: listLoader(someSessions) },
  parameters: {
    entry:
      '/sessions?period=all&project=%2Fhome%2Fdev%2Fexample-lib&state=working',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('No sessions match these filters.');
    await expect(canvas.getByText('0 sessions')).toBeVisible();
    await expect(stripTexts(canvasElement)).toEqual([
      'Working0',
      'Waiting for you1',
      'Inactive0',
    ]);
    await expect(
      within(strip(canvasElement)).getByRole('button', { pressed: true }),
    ).toHaveTextContent('Working0');
    await expect(canvas.queryByRole('region', { name: 'Sessions' })).toBeNull();
  },
};

export const UnknownState: Story = {
  args: { loadSessions: listLoader(someSessions) },
  parameters: { entry: '/sessions?period=all&state=Waiting&state=working' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('3 sessions');
    await expect(
      within(strip(canvasElement)).queryByRole('button', { pressed: true }),
    ).toBeNull();
  },
};

export const NoMatch: Story = {
  args: { loadSessions: listLoader([]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('No sessions match these filters.');
    await expect(canvas.getByText('0 sessions')).toBeVisible();
    await expect(stripTexts(canvasElement)).toEqual([
      'Working0',
      'Waiting for you0',
      'Inactive0',
    ]);
    await expect(
      canvas.queryByRole('button', { name: 'Show more' }),
    ).toBeNull();
  },
};

export const Loading: Story = {
  args: { loadSessions: () => new Promise(() => undefined) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('status', { name: 'Loading' });
    await expect(
      canvasElement.querySelector('.fd-sessions-summary-skeleton'),
    ).not.toBeNull();
    await expect(canvas.queryByText('Loading…')).toBeNull();
    await expect(
      canvasElement.querySelector('.fd-sessions-pending'),
    ).not.toBeNull();
    await expect(stripTexts(canvasElement)).toEqual([
      'Working',
      'Waiting for you',
      'Inactive',
    ]);
  },
};

export const DatabaseUnreachable: Story = {
  args: {
    loadSessions: () =>
      Promise.resolve({ status: 'unreachable', refreshSeconds: 3600 }),
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(
      'Database unreachable. Try again in a moment.',
    );
    await expect(
      canvasElement.querySelector('.fd-sessions-pending'),
    ).toBeNull();
    await expect(stripTexts(canvasElement)).toEqual([
      'Working',
      'Waiting for you',
      'Inactive',
    ]);
  },
};

const unreachableLater = storyGate();

function unreachableLaterLoader(): LoadSessions {
  return heldAfterFirst(
    unreachableLater,
    (call, filters: SessionFilters, limit: number) =>
      call === 1
        ? listResponse(sessionList(someSessions, filters, limit))
        : { status: 'unreachable' as const, refreshSeconds: 3600 },
  );
}

export const UnreachableAfterCounts: Story = {
  args: { loadSessions: unreachableLaterLoader() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('3 sessions');
    await userEvent.click(canvas.getByRole('button', { name: 'Last 7 days' }));
    await expect(stripTexts(canvasElement)).toEqual([
      'Working1',
      'Waiting for you1',
      'Inactive1',
    ]);
    unreachableLater.open();
    await canvas.findByText('Database unreachable. Try again in a moment.');
    await expect(stripTexts(canvasElement)).toEqual([
      'Working1',
      'Waiting for you1',
      'Inactive1',
    ]);
  },
};
