import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { IssueTrackerSection } from './IssueTrackerSection.tsx';
import type { OptionsLoad } from './project-tracker-api.ts';
import {
  gitHostTracker,
  jiraFactory,
  jiraOptionsOf,
  jiraTracker,
  noDoneCategory,
  optionsLoaderOf,
  switcherOf,
  trackerLoaderOf,
} from './project-tracker-fixtures.ts';
import { storyGate } from './story-gate.ts';
import { JIRA_BAD_TOKEN, heldOptions } from './tracker-form-fixtures.ts';

const meta = {
  component: IssueTrackerSection,
  args: {
    project: { id: 1, name: 'Billing' },
    gitHost: 'github',
    refreshSeconds: 3600,
    loadProjectTracker: fn(
      trackerLoaderOf({ status: 'ok', tracker: jiraTracker() }),
    ),
    loadTrackerOptions: fn(optionsLoaderOf(jiraOptionsOf())),
    switchToGitHost: fn(
      switcherOf({ status: 'saved', tracker: gitHostTracker(jiraFactory) }),
    ),
  },
} satisfies Meta<typeof IssueTrackerSection>;

export default meta;

type Story = StoryObj<typeof meta>;

const NOT_JIRA = 'docs/agents/factory.yml does not set tracker.kind to jira.';

function termsOf(canvasElement: HTMLElement): (string | null)[] {
  return [...canvasElement.querySelectorAll('.fd-tracker-lines dt')].map(
    (term) => term.textContent,
  );
}

function linesOf(canvasElement: HTMLElement): (string | null)[] {
  return [...canvasElement.querySelectorAll('.fd-tracker-states li')].map(
    (line) => line.textContent,
  );
}

function warningsOf(canvasElement: HTMLElement): (string | null)[] {
  return [...canvasElement.querySelectorAll('.fd-tracker-warning')].map(
    (warning) => warning.textContent,
  );
}

export const ConnectionDefault: Story = {
  name: "A Jira tracker on the connection's default project",
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Jira desk · Jira · https://acme.atlassian.net'),
    ).toBeVisible();
    await expect(
      canvas.getByText("ABC, the connection's default"),
    ).toBeVisible();
    await expect(
      canvas.getByText("Uses the connection's email and API token"),
    ).toBeVisible();
    await expect(termsOf(canvasElement)).toEqual([
      'Connection',
      'Jira project',
      'Label',
      'Credentials',
      'Jira project',
      'Label',
      'Done status',
    ]);
    await expect(
      canvas.getByText('A status of the Done category'),
    ).toBeVisible();
    await waitFor(() =>
      expect(args.loadTrackerOptions).toHaveBeenCalledWith(1, 4, 'ABC'),
    );
    await expect(linesOf(canvasElement)).toEqual([
      'Ready → To Do',
      'Working → In Progress',
      'Needs spec → Needs spec',
      'Review → In Review',
      'Blocked → Blocked',
    ]);
    await expect(warningsOf(canvasElement)).toEqual([]);
  },
};

export const OwnProjectAndLabel: Story = {
  name: 'A Jira tracker with its own project and a label',
  args: {
    loadProjectTracker: fn(
      trackerLoaderOf({
        status: 'ok',
        tracker: jiraTracker({
          team: 'OPS',
          effectiveTeam: 'OPS',
          label: 'agent',
          factory: { ...jiraFactory, team: 'ops', label: 'agent' },
        }),
      }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('OPS')).toBeVisible();
    await expect(canvas.getByText('ops')).toBeVisible();
    await expect(canvas.getAllByText('agent')).toHaveLength(2);
    await waitFor(() =>
      expect(args.loadTrackerOptions).toHaveBeenCalledWith(1, 4, 'OPS'),
    );
    await expect(warningsOf(canvasElement)).toEqual([]);
  },
};

export const JiraOnGitHost: Story = {
  name: 'factory.yml set to Jira on a git host project',
  args: {
    loadProjectTracker: fn(
      trackerLoaderOf({ status: 'ok', tracker: gitHostTracker(jiraFactory) }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        "docs/agents/factory.yml sets tracker.kind to jira, but this project reads its git host's issues.",
      ),
    ).toBeVisible();
    await expect(
      canvas.getByText('Tickets are the issues of GitHub.'),
    ).toBeVisible();
  },
};

export const NotJira: Story = {
  name: 'factory.yml not set to Jira on a Jira tracker',
  args: {
    loadProjectTracker: fn(
      trackerLoaderOf({
        status: 'ok',
        tracker: jiraTracker({ factory: { ...jiraFactory, kind: 'linear' } }),
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(NOT_JIRA)).toBeVisible();
  },
};

export const Mismatches: Story = {
  name: 'Jira project and label mismatches, with tracker.project set',
  args: {
    loadProjectTracker: fn(
      trackerLoaderOf({
        status: 'ok',
        tracker: jiraTracker({
          label: 'backend',
          factory: {
            ...jiraFactory,
            team: 'OPS',
            project: 'Web app',
            label: 'agent',
          },
        }),
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(
      'docs/agents/factory.yml sets tracker.team to OPS, not ABC.',
    );
    await expect(warningsOf(canvasElement)).toEqual([
      'docs/agents/factory.yml sets tracker.team to OPS, not ABC.',
      'docs/agents/factory.yml sets tracker.project, which Jira trackers do not use.',
      'docs/agents/factory.yml sets tracker.label to agent, not backend.',
    ]);
    await expect(termsOf(canvasElement)).not.toContain('Linear project');
  },
};

const statuses = storyGate();

export const MissingStatuses: Story = {
  name: 'Missing Jira statuses, with a done status',
  args: {
    loadProjectTracker: fn(
      trackerLoaderOf({
        status: 'ok',
        tracker: jiraTracker({
          factory: {
            ...jiraFactory,
            done: 'Shipped',
            states: { ...jiraFactory.states, blocked: 'On hold' },
          },
        }),
      }),
    ),
    loadTrackerOptions: fn(heldOptions(statuses, jiraOptionsOf())),
  },
  beforeEach: () => {
    statuses.close();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const blocked = await canvas.findByText('Blocked → On hold');
    await expect(blocked.textContent).toBe('Blocked → On hold');
    const top = blocked.getBoundingClientRect().top;
    statuses.open();
    await expect(
      await canvas.findByText(
        'Add these statuses to the Jira project ABC, or change docs/agents/factory.yml.',
      ),
    ).toBeVisible();
    await expect(linesOf(canvasElement)).toEqual([
      'Ready → To Do',
      'Working → In Progress',
      'Needs spec → Needs spec',
      'Review → In Review',
      'Blocked → On hold · Missing in ABC',
      'Done → Shipped · Missing in ABC',
    ]);
    await expect(blocked.getBoundingClientRect().top).toBe(top);
  },
};

export const NoDoneCategory: Story = {
  name: 'No status of the Done category, tracker.done not set',
  args: {
    loadTrackerOptions: fn(
      optionsLoaderOf(jiraOptionsOf({ states: noDoneCategory })),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Done → A status of the Done category'),
    ).toHaveTextContent('Missing in ABC');
    await expect(
      canvas.getByText(
        'Add these statuses to the Jira project ABC, or change docs/agents/factory.yml.',
      ),
    ).toBeVisible();
  },
};

const refused: OptionsLoad = { status: 'failed', message: JIRA_BAD_TOKEN };

export const OptionsRefused: Story = {
  name: 'The options call failing with a Jira refusal',
  args: { loadTrackerOptions: fn(optionsLoaderOf(refused)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        `Could not check the statuses with Jira: ${JIRA_BAD_TOKEN}`,
      ),
    ).toBeVisible();
    await expect(canvas.queryByText(/Missing in/)).toBeNull();
  },
};

export const UseGitHost: Story = {
  name: 'Use the git host: the confirmation for a Jira tracker',
  args: {
    loadProjectTracker: fn(
      trackerLoaderOf({
        status: 'ok',
        tracker: jiraTracker({
          ownToken: { setAt: '2026-03-12T10:00:00Z', setBy: null },
        }),
      }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Use the git host' }),
    );
    const dialog = within(
      await canvas.findByRole('dialog', {
        name: 'Collect tickets from GitHub issues again?',
      }),
    );
    await expect(
      dialog.getByText('Collected Jira tickets are removed from FactoryDeck.'),
    ).toBeVisible();
    await expect(dialog.queryByText(/own Linear key/)).toBeNull();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await userEvent.click(
      dialog.getByRole('button', { name: 'Use the git host' }),
    );
    await expect(
      await canvas.findByText('Tickets are the issues of GitHub.'),
    ).toBeVisible();
    await expect(args.switchToGitHost).toHaveBeenCalledWith(1);
  },
};
