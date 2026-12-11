import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, within } from 'storybook/test';
import type { SessionDetail, SubAgentSummary } from '../sessions/types.ts';
import {
  detailLoader,
  detailResponse,
  sessionWithSubAgents,
} from './session-fixtures.ts';
import { SessionPage } from './SessionPage.tsx';

function at(day: number, hours: number, minutes = 0): string {
  return new Date(2026, 2, day, hours, minutes).toISOString();
}

function agentAt(index: number): SubAgentSummary {
  const agent = sessionWithSubAgents.subAgents[index];
  if (agent === undefined) throw new Error(`No sub-agent ${String(index)}`);
  return agent;
}

const explore = agentAt(0);
const build = agentAt(1);
const other = agentAt(2);

function withTimes(
  firstAt: string | null,
  lastAt: string | null,
  agents: Array<[SubAgentSummary, string | null, string | null]>,
): SessionDetail {
  return {
    ...sessionWithSubAgents,
    firstAt,
    lastAt,
    subAgents: agents.map(([agent, start, end]) => ({
      ...agent,
      firstAt: start,
      lastAt: end,
    })),
  };
}

const meta = {
  component: SessionPage,
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/sessions/7f3a9c21?period=7d']}>
        <Routes>
          <Route path="/sessions/:id" element={<Story />} />
        </Routes>
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof SessionPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function marks(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll('[data-time-mark]')].map(
    (mark) => mark.textContent,
  );
}

function bars(canvasElement: HTMLElement): Array<HTMLElement | null> {
  return [...canvasElement.querySelectorAll('[data-line]')].map((line) =>
    line.querySelector<HTMLElement>('[data-bar]'),
  );
}

function spanText(canvasElement: HTMLElement): string | null {
  return canvasElement.querySelector('.fd-session-span')?.textContent ?? null;
}

export const OneDay: Story = {
  name: 'Sub-agents on one day',
  args: {
    loadSession: detailLoader(
      detailResponse(
        withTimes(at(4, 14, 0), at(4, 14, 45), [
          [explore, at(4, 14, 5), at(4, 14, 11)],
          [build, at(4, 14, 12), at(4, 14, 30)],
          [other, at(4, 14, 33), at(4, 14, 40)],
        ]),
      ),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'Sub-agents 3' });
    await expect(marks(canvasElement)).toEqual([
      '14:00',
      '14:15',
      '14:30',
      '14:45',
    ]);
    await expect(spanText(canvasElement)).toBe('14:00 → 14:45 · 45 min');
    await expect(
      canvas.queryByRole('button', { name: /Show more/ }),
    ).toBeNull();
    const group = canvas.getByRole('group', { name: 'Sub-agents' });
    await expect(
      within(group).getAllByRole('link', { name: '#52' })[0],
    ).toHaveAttribute('href', expect.stringMatching(/^\/features\/52\?/));
  },
};

export const SeveralDays: Story = {
  name: 'Sub-agents over several days',
  args: {
    loadSession: detailLoader(
      detailResponse(
        withTimes(at(4, 22, 0), at(6, 4, 0), [
          [explore, at(4, 22, 30), at(4, 23, 0)],
          [build, at(5, 9, 0), at(5, 18, 0)],
        ]),
      ),
    ),
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', {
      name: 'Sub-agents 2',
    });
    await expect(marks(canvasElement)).toEqual([
      '4 Mar, 22:00',
      '5 Mar, 08:00',
      '5 Mar, 18:00',
      '6 Mar, 04:00',
    ]);
    await expect(spanText(canvasElement)).toBe(
      '4 Mar, 22:00 → 6 Mar, 04:00 · 1 d 6 h',
    );
  },
};

export const ZeroSpan: Story = {
  name: 'Span of zero length',
  args: {
    loadSession: detailLoader(
      detailResponse(
        withTimes(at(4, 9, 30), at(4, 9, 30), [
          [explore, at(4, 9, 30), at(4, 9, 30)],
        ]),
      ),
    ),
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', {
      name: 'Sub-agents 1',
    });
    await expect(marks(canvasElement)).toEqual([]);
    await expect(spanText(canvasElement)).toBeNull();
    const [bar] = bars(canvasElement);
    await expect(bar?.style.left).toBe('0%');
    await expect(bar?.style.minWidth).toBe('4px');
  },
};

export const NoStart: Story = {
  name: 'A sub-agent with no start, one with no end',
  args: {
    loadSession: detailLoader(
      detailResponse(
        withTimes(at(4, 14, 0), at(4, 14, 45), [
          [explore, at(4, 14, 5), at(4, 14, 11)],
          [build, at(4, 14, 12), null],
          [other, null, null],
        ]),
      ),
    ),
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', {
      name: 'Sub-agents 3',
    });
    const [first, noEnd, noStart] = bars(canvasElement);
    await expect(first).not.toBeNull();
    await expect(noEnd).toBeNull();
    await expect(noStart).toBeNull();
    const metas = [...canvasElement.querySelectorAll('[data-meta]')].map(
      (meta) => meta.textContent,
    );
    await expect(metas[1]).toMatch(/· — · —$/);
    await expect(metas[2]).toMatch(/· — · —$/);
  },
};
