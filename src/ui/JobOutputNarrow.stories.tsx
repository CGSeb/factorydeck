import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { type ReactNode, useEffect, useState } from 'react';
import { expect, within } from 'storybook/test';
import { chooseOption, optionTexts } from './components/select-test.ts';
import { buildStepEvents } from './job-step-fixtures.ts';
import { NARROW_OUTPUT_QUERY } from './job-steps.ts';
import { JobOutput } from './JobOutput.tsx';

function NarrowQuery({ children }: { children: ReactNode }): ReactNode {
  const [original] = useState(() => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query) =>
      matchMedia(query === NARROW_OUTPUT_QUERY ? '(min-width: 0px)' : query);
    return matchMedia;
  });
  useEffect(
    () => () => {
      window.matchMedia = original;
    },
    [original],
  );
  return children;
}

const narrow: Decorator = (Story) => (
  <NarrowQuery>
    <section aria-labelledby="output-heading" style={{ maxWidth: 375 }}>
      <h2 id="output-heading">Output</h2>
      <Story />
    </section>
  </NarrowQuery>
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
  decorators: [narrow],
} satisfies Meta<typeof JobOutput>;

export default meta;

type Story = StoryObj<typeof meta>;

export const NarrowSelect: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole('navigation', { name: 'Steps' }),
    ).toBeNull();
    const select = canvas.getByRole('combobox', { name: 'Jump to step' });
    await expect(select).toHaveTextContent('Jump to step…');
    await expect(await optionTexts(select)).toEqual([
      'Jump to step…',
      'Agent started',
      'Test stack',
      'builder · #12',
      'reviewer · #12',
      'reviewer · #12 (2)',
      'reviewer · #12 (3)',
      'shipper · #12',
      'Ended',
    ]);
    await chooseOption(select, 'reviewer · #12 (2)');
    const log = canvas.getByRole('log', { name: 'Output' });
    await expect(log.querySelector('[data-step="17"]')).toHaveFocus();
    await expect(select).toHaveTextContent('Jump to step…');
    await chooseOption(select, 'reviewer · #12 (2)');
    await expect(log.querySelector('[data-step="17"]')).toHaveFocus();
  },
};

export const NarrowWithoutSteps: Story = {
  args: { lines: buildStepEvents.slice(2, 3), dropped: 40, ended: false },
  play: async ({ canvasElement }) => {
    const select = within(canvasElement).getByRole('combobox', {
      name: 'Jump to step',
    });
    await expect(await optionTexts(select)).toEqual([
      'Jump to step…',
      'Earlier steps not shown.',
      'No steps yet.',
    ]);
  },
};
