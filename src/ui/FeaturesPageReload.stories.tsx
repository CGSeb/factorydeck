import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, mocked, userEvent, waitFor, within } from 'storybook/test';
import type { BuildIssue } from './build-api.ts';
import { queuedAnswer, readyRow, secondReadyRow } from './build-fixtures.ts';
import { featuresLoaderOf } from './feature-fixtures.ts';
import type { LoadFeatures } from './features-api.ts';
import { FeaturesPage } from './FeaturesPage.tsx';
import { address, routed } from './features-story.ts';
import { type StoryGate, storyGate } from './story-gate.ts';

const ROWS = [readyRow, secondReadyRow];

function heldLoader(gate: StoryGate): LoadFeatures {
  gate.close();
  const answer = featuresLoaderOf(ROWS, true);
  let calls = 0;
  return fn<LoadFeatures>(async (...args) => {
    calls += 1;
    if (calls > 1) await gate.passed();
    return answer(...args);
  });
}

const meta = {
  title: 'FeaturesPage/Reload',
  component: FeaturesPage,
  args: {
    loadFeatures: featuresLoaderOf(ROWS, true),
    buildIssue: fn<BuildIssue>((key) => Promise.resolve(queuedAnswer(key))),
  },
  decorators: [routed('/features?period=7d')],
} satisfies Meta<typeof FeaturesPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function line(canvasElement: HTMLElement): Element | null {
  return canvasElement.querySelector('.fd-page-header .fd-reload-line');
}

function busyRegions(canvasElement: HTMLElement): Element[] {
  return [...canvasElement.querySelectorAll('[aria-busy="true"]')];
}

async function loaded(canvasElement: HTMLElement): Promise<void> {
  await within(canvasElement).findByRole('rowheader', { name: / \(#60\)$/ });
}

async function expectOnlyTableVeiled(
  canvasElement: HTMLElement,
): Promise<void> {
  const canvas = within(canvasElement);
  const veiled = busyRegions(canvasElement);
  await expect(veiled).toHaveLength(1);
  for (const table of canvas.getAllByRole('table')) {
    await expect(veiled[0]).toContainElement(table);
  }
  const header = canvasElement.querySelector('.fd-page-header');
  for (const control of [
    canvas.getByRole('group', { name: 'Stages' }),
    canvas.getByRole('combobox', { name: 'Sort by' }),
  ]) {
    await expect(header).toContainElement(control);
    await expect(veiled[0]).not.toContainElement(control);
  }
}

const periodGate = storyGate();

export const PeriodChange: Story = {
  name: 'Period change shows the line and the veil until data lands',
  args: { loadFeatures: heldLoader(periodGate) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await loaded(canvasElement);
    await expect(line(canvasElement)).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Last 30 days' }));
    await expect(address(canvasElement)).toHaveTextContent(/period=30d/);
    await expect(
      canvas.getByRole('button', { name: 'Last 30 days' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(line(canvasElement)).toHaveAttribute('aria-hidden', 'true');
    await expectOnlyTableVeiled(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'All time' }));
    await expect(
      canvasElement.querySelectorAll('.fd-reload-line'),
    ).toHaveLength(1);
    await expect(busyRegions(canvasElement)).toHaveLength(1);
    periodGate.open();
    await waitFor(() => expect(line(canvasElement)).toBeNull());
    await expect(busyRegions(canvasElement)).toHaveLength(0);
  },
};

const buildGate = storyGate();

export const BuildReload: Story = {
  name: 'A reload after Build shows no line and no veil',
  args: { loadFeatures: heldLoader(buildGate) },
  play: async ({ canvasElement, args }) => {
    await loaded(canvasElement);
    const calls = mocked(args.loadFeatures).mock.calls.length;
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Build issue #60' }),
    );
    await waitFor(() =>
      expect(mocked(args.loadFeatures).mock.calls.length).toBeGreaterThan(
        calls,
      ),
    );
    await expect(line(canvasElement)).toBeNull();
    await expect(busyRegions(canvasElement)).toHaveLength(0);
    buildGate.open();
  },
};
