import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import { IssueTrackerSection } from './IssueTrackerSection.tsx';
import type {
  LoadProjectTracker,
  ProjectTracker,
  TrackerLoad,
} from './project-tracker-api.ts';
import {
  gitHostTracker,
  jiraFactory,
  jiraOptionsOf,
  jiraTracker,
  optionsLoaderOf,
  switcherOf,
  trackerLoaderOf,
} from './project-tracker-fixtures.ts';
import { afterRefreshes, heldAfterFirst, storyGate } from './story-gate.ts';

const SITE = 'https://acme.atlassian.net';
const MISSING =
  'Add these statuses to the Jira project ABC, or change docs/agents/factory.yml.';

function loaderOf(tracker: ProjectTracker): LoadProjectTracker {
  return fn(trackerLoaderOf({ status: 'ok', tracker }));
}

function keysOf(count: number): string[] {
  return Array.from(
    { length: count },
    (_, index) => `ABC-${String(index + 1)}`,
  );
}

const meta = {
  component: IssueTrackerSection,
  args: {
    project: { id: 1, name: 'Billing' },
    gitHost: 'github',
    refreshSeconds: 3600,
    loadProjectTracker: loaderOf(
      jiraTracker({
        unclosed: ['ABC-12'],
        factory: { ...jiraFactory, done: 'Done' },
      }),
    ),
    loadTrackerOptions: fn(optionsLoaderOf(jiraOptionsOf())),
    switchToGitHost: fn(
      switcherOf({ status: 'saved', tracker: gitHostTracker(jiraFactory) }),
    ),
  },
} satisfies Meta<typeof IssueTrackerSection>;

export default meta;

type Story = StoryObj<typeof meta>;

function warningsOf(canvasElement: HTMLElement): Element[] {
  return [...canvasElement.querySelectorAll('.fd-tracker-warning')];
}

async function unclosedLine(canvasElement: HTMLElement): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  const lead = await canvas.findByText(/^No Jira transition leads to/);
  const line = lead.closest('.fd-tracker-warning');
  if (!(line instanceof HTMLElement))
    throw new Error('The line is not a warning');
  return line;
}

async function expectLastWarning(
  canvasElement: HTMLElement,
  line: HTMLElement,
): Promise<void> {
  await expect(warningsOf(canvasElement).at(-1)).toBe(line);
}

async function expectKeyLink(line: HTMLElement, key: string): Promise<void> {
  const link = within(line).getByRole('link', { name: key });
  await expect(link).toHaveAttribute('href', `${SITE}/browse/${key}`);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noreferrer');
}

export const OneTicket: Story = {
  name: 'One unclosed Jira ticket, tracker.done set',
  play: async ({ canvasElement }) => {
    const line = await unclosedLine(canvasElement);
    await expect(line).toHaveTextContent(
      'No Jira transition leads to Done for ABC-12: this merged ticket stays open. Add the transition to its workflow; FactoryDeck tries again after each collection.',
    );
    await expectKeyLink(line, 'ABC-12');
    await expectLastWarning(canvasElement, line);
  },
};

export const TwoTickets: Story = {
  name: 'Two unclosed Jira tickets, tracker.done set',
  args: {
    loadProjectTracker: loaderOf(
      jiraTracker({
        unclosed: ['ABC-12', 'ABC-15'],
        factory: { ...jiraFactory, done: 'Done' },
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const line = await unclosedLine(canvasElement);
    await expect(line).toHaveTextContent(
      'No Jira transition leads to Done for ABC-12, ABC-15: these merged tickets stay open. Add the transition to their workflow; FactoryDeck tries again after each collection.',
    );
    await expectKeyLink(line, 'ABC-12');
    await expectKeyLink(line, 'ABC-15');
    await expectLastWarning(canvasElement, line);
  },
};

export const SevenTickets: Story = {
  name: 'Seven unclosed Jira tickets, no tracker.done: 5 keys and 2 more',
  args: {
    loadProjectTracker: loaderOf(jiraTracker({ unclosed: keysOf(7) })),
  },
  play: async ({ canvasElement }) => {
    const line = await unclosedLine(canvasElement);
    await expect(line).toHaveTextContent(
      'No Jira transition leads to a done status for ABC-1, ABC-2, ABC-3, ABC-4, ABC-5 and 2 more: these merged tickets stay open. Add the transition to their workflow; FactoryDeck tries again after each collection.',
    );
    const links = within(line).getAllByRole('link');
    await expect(links.map((link) => link.textContent)).toEqual(keysOf(5));
    await expectKeyLink(line, 'ABC-5');
    await expectLastWarning(canvasElement, line);
  },
};

export const WithOtherWarnings: Story = {
  name: 'Unclosed Jira tickets with a project mismatch and missing statuses: the line last',
  args: {
    loadProjectTracker: loaderOf(
      jiraTracker({
        unclosed: ['ABC-12', 'ABC-15'],
        factory: {
          ...jiraFactory,
          team: 'OPS',
          done: 'Shipped',
          states: { ...jiraFactory.states, blocked: 'On hold' },
        },
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(MISSING);
    const line = await unclosedLine(canvasElement);
    await expect(
      warningsOf(canvasElement).map((warning) => warning.textContent),
    ).toEqual([
      'docs/agents/factory.yml sets tracker.team to OPS, not ABC.',
      MISSING,
      'No Jira transition leads to Shipped for ABC-12, ABC-15: these merged tickets stay open. Add the transition to their workflow; FactoryDeck tries again after each collection.',
    ]);
    await expectKeyLink(line, 'ABC-15');
    await expectLastWarning(canvasElement, line);
  },
};

export const NoUnclosed: Story = {
  name: 'A Jira project with no unclosed ticket: no line',
  args: {
    loadProjectTracker: loaderOf(
      jiraTracker({ factory: { ...jiraFactory, done: 'Done' } }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Done → Done')).toBeVisible();
    await expect(canvas.queryByText(/No Jira transition/)).toBeNull();
    await expect(warningsOf(canvasElement)).toEqual([]);
  },
};

const closed = storyGate();

export const ClosedAtRefresh: Story = {
  name: 'The line goes away at the first refresh whose list is empty, nothing above it moves',
  args: {
    refreshSeconds: 0.02,
    loadProjectTracker: fn<LoadProjectTracker>(
      heldAfterFirst(closed, (call): TrackerLoad => ({
        status: 'ok',
        tracker: jiraTracker({ unclosed: call === 1 ? ['ABC-12'] : [] }),
      })),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await unclosedLine(canvasElement);
    const blocked = canvas.getByText('Blocked → Blocked');
    const top = blocked.getBoundingClientRect().top;
    closed.open();
    await waitFor(
      () => expect(canvas.queryByText(/No Jira transition/)).toBeNull(),
      { timeout: 5000 },
    );
    await expect(canvas.getByText('Blocked → Blocked')).toBe(blocked);
    await expect(blocked.getBoundingClientRect().top).toBe(top);
    await afterRefreshes([args.loadProjectTracker], 2);
    await expect(canvas.queryByText(/No Jira transition/)).toBeNull();
  },
};
