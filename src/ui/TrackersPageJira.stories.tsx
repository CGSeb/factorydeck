import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { heldAfterFirst, storyGate } from './story-gate.ts';
import { memoryDataRouter } from './story-router.ts';
import {
  JIRA_INPUT,
  addedJiraConnection,
  addingTracker,
  jiraConnection,
  savingTracker,
  someConnections,
  trackersLoaderOf,
  trackersResponse,
} from './trackers-fixtures.ts';
import { ADD_CONNECTION, KIND, SAVE } from './trackers-view.ts';
import { TrackersPage } from './TrackersPage.tsx';

const [acme] = someConnections;

const listed = trackersResponse(
  acme === undefined ? [] : [acme, jiraConnection],
);

const meta = {
  component: TrackersPage,
  title: 'TrackersPage/Jira',
  args: {
    loadTrackers: trackersLoaderOf(listed),
    addTracker: fn(
      addingTracker({ status: 'added', connection: addedJiraConnection }),
    ),
    saveTracker: fn(
      savingTracker({
        status: 'saved',
        connection: { ...jiraConnection, name: 'Atlas desk' },
      }),
    ),
  },
  decorators: [
    (Story) =>
      memoryDataRouter('/trackers', [{ path: '*', element: <Story /> }]),
  ],
} satisfies Meta<typeof TrackersPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function rowTexts(canvasElement: HTMLElement): string[][] {
  return [...canvasElement.querySelectorAll('[role="region"] tbody tr')].map(
    (row) => [...row.children].slice(0, 5).map((cell) => cell.textContent),
  );
}

export const LinearAndJira: Story = {
  name: 'A Linear and a Jira connection, the Jira token set by a removed account',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole('table', { name: 'Issue trackers' });
    await expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      'Name',
      'Kind',
      'Site',
      'Default team or project',
      'Key',
      'Actions',
    ]);
    await expect(rowTexts(canvasElement)).toEqual([
      ['acme', 'Linear', 'acme', 'ENG', 'Key set on 3 Feb 2026 by Ada'],
      [
        'Jira desk',
        'Jira',
        'acme.atlassian.net',
        'ABC',
        'API token of ada@example.com set on 20 Mar 2026 by a removed account',
      ],
    ]);
    await expect(within(table).queryByRole('link')).toBeNull();
    const date = within(table).getByText('20 Mar 2026');
    await expect(date).toHaveAttribute('datetime', '2026-03-20T08:30:00Z');
    await expect(date).toHaveAttribute('title');
  },
};

export const JiraWithoutEmail: Story = {
  name: 'A Jira connection without an email',
  args: {
    loadTrackers: trackersLoaderOf(
      trackersResponse([{ ...jiraConnection, email: null }]),
    ),
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('table');
    await expect(rowTexts(canvasElement)[0]?.[4]).toBe(
      'API token set on 20 Mar 2026 by a removed account',
    );
  },
};

export const JiraAdded: Story = {
  name: 'A Jira connection added shows at once at its place',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: ADD_CONNECTION }),
    );
    await userEvent.click(
      within(await canvas.findByRole('group', { name: KIND })).getByRole(
        'button',
        { name: 'Jira' },
      ),
    );
    await userEvent.type(canvas.getByLabelText('Name'), JIRA_INPUT.name);
    await userEvent.type(canvas.getByLabelText('Site'), JIRA_INPUT.site);
    await userEvent.type(canvas.getByLabelText('Email'), JIRA_INPUT.email);
    await userEvent.type(
      canvas.getByLabelText('Default project'),
      JIRA_INPUT.team,
    );
    await userEvent.type(canvas.getByLabelText('API token'), JIRA_INPUT.token);
    await userEvent.click(canvas.getByRole('button', { name: SAVE }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(args.addTracker).toHaveBeenCalledWith(JIRA_INPUT);
    await expect(rowTexts(canvasElement).map(([name]) => name)).toEqual([
      'acme',
      'Helpdesk',
      'Jira desk',
    ]);
  },
};

const editedGate = storyGate();

export const JiraEdited: Story = {
  name: 'A Jira connection edited shows the answer at once',
  args: {
    loadTrackers: fn(heldAfterFirst(editedGate, () => listed)),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Edit Jira desk' }),
    );
    await canvas.findByRole('dialog', { name: 'Edit Jira desk' });
    await expect(canvas.getByText('Site: acme.atlassian.net')).toBeVisible();
    const name = canvas.getByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Atlas desk');
    await userEvent.click(canvas.getByRole('button', { name: SAVE }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(args.saveTracker).toHaveBeenCalledWith(4, {
      name: 'Atlas desk',
    });
    await expect(rowTexts(canvasElement).map(([name]) => name)).toEqual([
      'acme',
      'Atlas desk',
    ]);
    editedGate.open();
  },
};
