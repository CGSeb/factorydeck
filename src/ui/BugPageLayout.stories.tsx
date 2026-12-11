import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, within } from 'storybook/test';
import { versionedBugLoader } from './bug-detail-fixtures.ts';
import { APP } from './feature-fixtures.ts';
import { FeaturePage } from './FeaturePage.tsx';

const NOW = new Date('2026-11-20T09:00:00.000Z');

const meta = {
  title: 'BugPage/Layout',
  component: FeaturePage,
  args: { loadFeature: versionedBugLoader(), kind: 'bug', now: NOW },
  decorators: [
    (Story) => (
      <MemoryRouter
        initialEntries={[
          `/bugs/76?project=${encodeURIComponent(APP)}&period=all`,
        ]}
      >
        <Routes>
          <Route path="/bugs/:reference" element={<Story />} />
        </Routes>
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof FeaturePage>;

export default meta;

type Story = StoryObj<typeof meta>;

function versionBar(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('navigation', { name: 'Versions' });
}

export const VersionBarThenStrip: Story = {
  name: 'Version bar, then the strip; fix and version blocks first',
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', {
      name: 'Totals double after import (#76)',
    });
    const header = canvasElement.querySelector('.fd-page-header');
    const strip = within(canvasElement).getByRole('list', {
      name: 'Stage of the issue',
    });
    await expect(strip.closest('.fd-page-header')).toBe(header);
    await expect(
      versionBar(canvasElement).compareDocumentPosition(strip) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await expect(
      strip.querySelector('[aria-current="step"]'),
    ).toHaveTextContent(/^Workingsince /);
    const aside = canvasElement.querySelector('.fd-split > .fd-aside');
    const blocks = [
      ...(aside?.querySelectorAll('.fd-aside > .fd-aside > *') ?? []),
    ];
    await expect(blocks.map((block) => block.className)).toEqual([
      'fd-fix',
      'fd-version',
      'fd-summary-tiles',
      'fd-summary-split',
      'fd-summary-list',
    ]);
  },
};
