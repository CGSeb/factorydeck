import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import {
  inactiveSessions,
  listLoader,
  listResponse,
  sessionList,
  someSessions,
  waitingSession,
  workingSession,
} from './session-fixtures.ts';
import type { LoadSessions, SessionFilters } from './sessions-api.ts';
import { SessionsPage } from './SessionsPage.tsx';
import {
  address,
  groupToggles,
  rowTexts,
  sessionsRouted,
  sessionsTable as table,
  storedGroups,
  strip,
  stripTexts,
} from './sessions-story.ts';
import { afterRefreshes, heldAfterFirst, storyGate } from './story-gate.ts';

const meta = {
  component: SessionsPage,
  decorators: [sessionsRouted],
} satisfies Meta<typeof SessionsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const GroupsWithInactiveFolded: Story = {
  args: { loadSessions: listLoader(someSessions) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('3 sessions');
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Sessions' }),
    ).toBeVisible();
    await expect(stripTexts(canvasElement)).toEqual([
      'Working1',
      'Waiting for you1',
      'Inactive1',
    ]);
    await expect(
      within(strip(canvasElement)).queryByRole('button', { pressed: true }),
    ).toBeNull();
    await expect(rowTexts(canvasElement)[0]).toBe(
      'TitleWork itemLast activityDurationTokens',
    );
    await expect(
      canvas.queryByRole('columnheader', { name: 'State' }),
    ).toBeNull();
    await expect(groupToggles(canvasElement)).toEqual([
      'Working1 true',
      'Waiting for you1 true',
      'Inactive1 false',
    ]);
    const rows = rowTexts(canvasElement);
    await expect(rows).toHaveLength(6);
    await expect(rows[2]).toMatch(/^Add the export button.*Example App/);
    await expect(rows[4]).toMatch(/^b81e44d0example-lib—/);
    await expect(
      canvas.queryByRole('link', { name: 'Fix the flaky test' }),
    ).toBeNull();
    await expect(
      within(table(canvasElement)).getByRole('link', { name: '#52' }),
    ).toHaveAttribute(
      'href',
      '/features/52?project=%2Fhome%2Fdev%2Fexample-app&period=all',
    );
    await expect(
      canvas.getByRole('link', { name: 'Add the export button' }),
    ).toHaveAttribute(
      'href',
      '/sessions/7f3a9c21-0000-4000-8000-000000000001?period=all',
    );
    await expect(
      canvas.queryByRole('button', { name: 'Show more' }),
    ).toBeNull();
    await expect(storedGroups()).toBeNull();
  },
};

function pagedLoader(): LoadSessions {
  const sessions = [workingSession, waitingSession, ...inactiveSessions];
  return (filters, limit) =>
    Promise.resolve(listResponse(sessionList(sessions, filters, limit / 10)));
}

export const InactiveOpenedWithShowMore: Story = {
  args: { loadSessions: pagedLoader() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('14 sessions');
    await expect(canvas.queryByText('5 of 12')).toBeNull();
    await userEvent.click(
      within(table(canvasElement)).getByRole('button', {
        name: 'Inactive 12',
      }),
    );
    await expect(storedGroups()).toBe('{"inactive":"open"}');
    await expect(rowTexts(canvasElement)).toHaveLength(12);
    const more = within(table(canvasElement)).getByText('5 of 12');
    await expect(more).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Show more' }));
    await within(table(canvasElement)).findByText('10 of 12');
    await expect(rowTexts(canvasElement)).toHaveLength(17);
    await expect(rowTexts(canvasElement)[16]).toBe('10 of 12Show more');
    await expect(stripTexts(canvasElement)).toEqual([
      'Working1',
      'Waiting for you1',
      'Inactive12',
    ]);
    await userEvent.click(canvas.getByRole('button', { name: 'Show more' }));
    await within(table(canvasElement)).findByRole('link', {
      name: 'Synthetic session 12',
    });
    await expect(
      canvas.queryByRole('button', { name: 'Show more' }),
    ).toBeNull();
    await userEvent.click(
      within(strip(canvasElement)).getByRole('button', { name: 'Working 1' }),
    );
    await userEvent.click(
      within(strip(canvasElement)).getByRole('button', { name: 'Working 1' }),
    );
    await within(table(canvasElement)).findByText('5 of 12');
  },
};

export const OneProject: Story = {
  args: { loadSessions: listLoader(someSessions) },
  parameters: {
    entry: '/sessions?period=7d&project=%2Fhome%2Fdev%2Fexample-app',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('1 session');
    await expect(
      canvas.queryByRole('columnheader', { name: 'Project' }),
    ).toBeNull();
    await expect(
      canvas.getByRole('link', { name: 'Add the export button' }),
    ).toHaveAttribute(
      'href',
      '/sessions/7f3a9c21-0000-4000-8000-000000000001?project=%2Fhome%2Fdev%2Fexample-app&period=7d',
    );
    await userEvent.click(
      within(strip(canvasElement)).getByRole('button', { name: 'Working 1' }),
    );
    await expect(address(canvasElement)).toHaveTextContent(
      '?period=7d&project=%2Fhome%2Fdev%2Fexample-app&state=working',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'All time' }));
    await expect(address(canvasElement)).toHaveTextContent(
      '?period=all&project=%2Fhome%2Fdev%2Fexample-app&state=working',
    );
  },
};

const refreshed = storyGate();

function refreshingLoader(): LoadSessions {
  return fn(
    heldAfterFirst(
      refreshed,
      (call, filters: SessionFilters, limit: number) => {
        const working =
          call === 1
            ? workingSession
            : { ...workingSession, state: 'waiting' as const };
        return {
          ...listResponse(
            sessionList([working, ...inactiveSessions], filters, limit / 10),
          ),
          refreshSeconds: 0.2,
        };
      },
    ),
  );
}

function Refreshing({ load }: { load: LoadSessions }): ReactElement {
  const [loader] = useState(() => load);
  return <SessionsPage loadSessions={loader} />;
}

export const RefreshMovesSessions: Story = {
  args: { loadSessions: refreshingLoader() },
  parameters: { groupFolds: { inactive: 'open' } },
  render: (args) => <Refreshing load={args.loadSessions} />,
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('13 sessions');
    await expect(groupToggles(canvasElement)).toEqual([
      'Working1 true',
      'Inactive12 true',
    ]);
    await userEvent.click(canvas.getByRole('button', { name: 'Show more' }));
    await expect(
      within(table(canvasElement)).getByText('5 of 12'),
    ).toBeVisible();
    await expect(rowTexts(canvasElement)).toHaveLength(10);
    refreshed.open();
    await within(table(canvasElement)).findByText('10 of 12');
    await expect(groupToggles(canvasElement)).toEqual([
      'Waiting for you1 true',
      'Inactive12 true',
    ]);
    await expect(rowTexts(canvasElement)[2]).toMatch(/^Add the export button/);
    await afterRefreshes([args.loadSessions]);
    await expect(
      within(table(canvasElement)).getByText('10 of 12'),
    ).toBeVisible();
    await expect(rowTexts(canvasElement)).toHaveLength(15);
    await waitFor(() =>
      expect(stripTexts(canvasElement)).toEqual([
        'Working0',
        'Waiting for you1',
        'Inactive12',
      ]),
    );
  },
};

export const At1024: Story = {
  args: { loadSessions: listLoader(someSessions) },
  decorators: [
    (Story) => (
      <div style={{ width: 1024 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText('3 sessions');
  },
};

export const KeyReference: Story = {
  name: 'Key reference',
  args: {
    loadSessions: listLoader([
      {
        ...workingSession,
        workItem: null,
        workItemReference: 'ENG-123',
        issue: { status: 'not-collected' },
        kind: null,
      },
    ]),
  },
  parameters: { entry: '/sessions?period=7d' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('link', { name: 'ENG-123' }),
    ).toHaveAttribute(
      'href',
      '/features/ENG-123?project=%2Fhome%2Fdev%2Fexample-app&period=7d',
    );
    await expect(canvas.queryByText(/#ENG/)).toBeNull();
  },
};
