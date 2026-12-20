import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useEffect, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { heldMotionTimer } from './components/motion-timer.ts';
import { heldMotionFrame } from './components/story-motion.ts';
import type { RunEventItem } from './job-api.ts';
import {
  buildStepEvents,
  currentRows,
  insideMenu,
  newStepEvent,
  plainEvents,
  runningStepEvents,
} from './job-step-fixtures.ts';
import { JobOutput } from './JobOutput.tsx';
import { storyGate } from './story-gate.ts';

const section: Decorator = (Story) => (
  <section aria-labelledby="output-heading">
    <h2 id="output-heading">Output</h2>
    <Story />
  </section>
);

const meta = {
  component: JobOutput,
  args: {
    lines: buildStepEvents,
    dropped: 0,
    total: buildStepEvents.length,
    empty: undefined,
    ended: true,
    labelledBy: 'output-heading',
  },
  decorators: [section],
} satisfies Meta<typeof JobOutput>;

export default meta;

type Story = StoryObj<typeof meta>;

function steps(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('navigation', { name: 'Steps' });
}

function log(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('log', { name: 'Output' });
}

function rowNames(canvasElement: HTMLElement): string[] {
  return within(steps(canvasElement))
    .queryAllByRole('button')
    .map((row) => row.querySelector('.fd-job-step-name')?.textContent ?? '');
}

function banner(canvasElement: HTMLElement, sequence: number): HTMLElement {
  const found = log(canvasElement).querySelector<HTMLElement>(
    `[data-step="${String(sequence)}"]`,
  );
  if (found === null) throw new Error(`No banner ${String(sequence)}`);
  return found;
}

function logTop(element: HTMLElement): number {
  return element.getBoundingClientRect().top + element.clientTop;
}

export const FinishedBuild: Story = {
  play: async ({ canvasElement }) => {
    await expect(rowNames(canvasElement)).toEqual([
      'Agent started',
      'Test stack',
      'builder · #12',
      'reviewer · #12',
      'reviewer · #12 (2)',
      'reviewer · #12 (3)',
      'shipper · #12',
      'Ended',
    ]);
    const first = banner(canvasElement, 11);
    await expect(first).toHaveAttribute('tabindex', '-1');
    await expect(first.textContent).toContain('reviewer · #12');
    await expect(
      first.querySelector('.fd-visually-hidden')?.textContent,
    ).toMatch(
      /^Step: reviewer · #12, Start a subagent: Review #12, \d\d:\d\d:16$/,
    );
    await expect(
      log(canvasElement).querySelectorAll('.fd-job-line:not([data-step])'),
    ).toHaveLength(buildStepEvents.length - 8);
  },
};

const held = heldMotionTimer();

export const JumpToStep: Story = {
  decorators: [heldMotionFrame(held)],
  play: async ({ canvasElement }) => {
    const pageScroll = window.scrollY;
    const row = within(steps(canvasElement)).getByRole('button', {
      name: /^reviewer · #12 \(2\)/,
    });
    await userEvent.click(row);
    const target = banner(canvasElement, 17);
    const box = log(canvasElement);
    await expect(
      Math.abs(target.getBoundingClientRect().top - logTop(box)),
    ).toBeLessThanOrEqual(1);
    await expect(window.scrollY).toBe(pageScroll);
    await expect(target).toHaveFocus();
    await expect(target).toHaveAttribute('data-highlight');
    await expect(row).toHaveAttribute('aria-current', 'step');
    await expect(
      steps(canvasElement).querySelectorAll('[aria-current]'),
    ).toHaveLength(1);
    held.release();
    await waitFor(() => expect(target).not.toHaveAttribute('data-highlight'));
  },
};

export const JumpNearTheEnd: Story = {
  play: async ({ canvasElement }) => {
    const row = within(steps(canvasElement)).getByRole('button', {
      name: /^Ended/,
    });
    row.focus();
    await userEvent.keyboard('{Enter}');
    const box = log(canvasElement);
    await expect(
      Math.abs(box.scrollHeight - box.clientHeight - box.scrollTop),
    ).toBeLessThanOrEqual(1);
    await expect(banner(canvasElement, 34)).toHaveFocus();
    await expect(row).toHaveAttribute('aria-current', 'step');
  },
};

const arrival = storyGate();

function ArrivingStep(): ReactElement {
  const [lines, setLines] = useState(() => {
    arrival.close();
    return runningStepEvents;
  });
  useEffect(() => {
    let active = true;
    void arrival.passed().then(() => {
      if (active) setLines([...runningStepEvents, newStepEvent]);
    });
    return () => {
      active = false;
    };
  }, []);
  return (
    <JobOutput
      lines={lines}
      dropped={0}
      total={lines.length}
      empty={undefined}
      ended={false}
      labelledBy="output-heading"
    />
  );
}

export const NewStepArrives: Story = {
  render: () => <ArrivingStep />,
  play: async ({ canvasElement }) => {
    const pageScroll = window.scrollY;
    const before = rowNames(canvasElement);
    await expect(before).toHaveLength(5);
    const list = steps(canvasElement);
    await expect(currentRows(list)).toHaveLength(1);
    await expect(currentRows(list)[0]).toHaveTextContent(
      /^reviewer · #12 \(2\)/,
    );
    arrival.open();
    await waitFor(() =>
      expect(rowNames(canvasElement).at(-1)).toBe('reviewer · #12 (3)'),
    );
    await expect(rowNames(canvasElement).slice(0, 5)).toEqual(before);
    const last = within(list).getAllByRole('button').at(-1);
    if (last === undefined) throw new Error('No step row');
    await expect(currentRows(list)).toEqual([last]);
    await waitFor(() => expect(insideMenu(list, last)).toBe(true));
    await expect(window.scrollY).toBe(pageScroll);
  },
};

const loaded = storyGate();
const shipping = buildStepEvents.slice(0, 33);

function LoadedAtTheEnd(): ReactElement {
  const [lines, setLines] = useState<readonly RunEventItem[]>(() => {
    loaded.close();
    return [];
  });
  useEffect(() => {
    let active = true;
    void loaded.passed().then(() => {
      if (active) setLines(shipping);
    });
    return () => {
      active = false;
    };
  }, []);
  return (
    <JobOutput
      lines={lines}
      dropped={0}
      total={lines.length}
      empty={undefined}
      ended={false}
      labelledBy="output-heading"
    />
  );
}

export const RunningAtTheEnd: Story = {
  render: () => <LoadedAtTheEnd />,
  play: async ({ canvasElement }) => {
    loaded.open();
    await waitFor(() =>
      expect(rowNames(canvasElement).at(-1)).toBe('shipper · #12'),
    );
    const box = log(canvasElement);
    await expect(
      box.scrollHeight - box.clientHeight - box.scrollTop,
    ).toBeLessThanOrEqual(24);
    const shipper = banner(canvasElement, 29).getBoundingClientRect();
    await expect(shipper.top).toBeGreaterThanOrEqual(logTop(box));
    await expect(shipper.bottom).toBeLessThanOrEqual(
      box.getBoundingClientRect().bottom,
    );
    const list = steps(canvasElement);
    const last = within(list).getAllByRole('button').at(-1);
    if (last === undefined) throw new Error('No step row');
    await expect(currentRows(list)).toEqual([last]);
    await waitFor(() => expect(insideMenu(list, last)).toBe(true));
  },
};

export const NoStepYet: Story = {
  args: { lines: plainEvents, total: plainEvents.length, ended: false },
  play: async ({ canvasElement }) => {
    await expect(steps(canvasElement)).toHaveTextContent('No steps yet.');
    await expect(rowNames(canvasElement)).toEqual([]);
  },
};

export const NoStepOnEndedRun: Story = {
  args: { lines: plainEvents, total: plainEvents.length },
  play: async ({ canvasElement }) => {
    await expect(steps(canvasElement)).toHaveTextContent('No steps.');
  },
};

export const EarlierStepsHidden: Story = {
  args: {
    lines: buildStepEvents.slice(12),
    dropped: 5012,
    total: 5000 + buildStepEvents.length,
  },
  play: async ({ canvasElement }) => {
    const list = steps(canvasElement);
    await expect(list.firstElementChild?.firstElementChild).toHaveTextContent(
      'Earlier steps not shown.',
    );
    await expect(rowNames(canvasElement)).toEqual([
      'reviewer · #12',
      'reviewer · #12 (2)',
      'shipper · #12',
      'Ended',
    ]);
  },
};

export const EarlierLinesWithoutStep: Story = {
  args: {
    lines: plainEvents,
    dropped: 5000,
    total: 5000 + plainEvents.length,
    ended: false,
  },
  play: async ({ canvasElement }) => {
    await expect(steps(canvasElement)).toHaveTextContent(
      'Earlier steps not shown.No steps yet.',
    );
  },
};
