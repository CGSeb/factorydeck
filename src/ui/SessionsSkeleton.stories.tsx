import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Aside } from './components/Aside.tsx';
import { PageHeader } from './components/PageHeader.tsx';
import { SplitPage } from './components/SplitPage.tsx';
import {
  SessionAsideSkeleton,
  SessionListSkeleton,
  SessionMainSkeleton,
  SessionTitleSkeleton,
  SessionsSummarySkeleton,
} from './SessionsSkeleton.tsx';

const meta = {
  component: SessionListSkeleton,
  render: () => (
    <div className="fd-sessions">
      <PageHeader
        title="Sessions"
        summary={<SessionsSummarySkeleton />}
        pending
      />
      <SessionListSkeleton />
    </div>
  ),
} satisfies Meta<typeof SessionListSkeleton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SessionList: Story = {
  name: 'Session list',
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('status', { name: 'Loading' }),
    ).toBeInTheDocument();
    await expect(
      canvasElement.querySelectorAll('.fd-sessions-group-skeleton'),
    ).toHaveLength(3);
  },
};

export const SessionPage: Story = {
  name: 'Session page',
  render: () => (
    <div className="fd-sessions fd-session-page">
      <PageHeader
        title={<SessionTitleSkeleton />}
        back={{ label: 'Sessions', href: '/sessions' }}
        summary={<SessionsSummarySkeleton />}
        pending
      />
      <SplitPage
        aside={
          <Aside>
            <SessionAsideSkeleton />
          </Aside>
        }
      >
        <SessionMainSkeleton />
      </SplitPage>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getAllByRole('status', { name: 'Loading' }),
    ).toHaveLength(2);
    await expect(
      canvasElement.querySelectorAll('.fd-session-timeline-skeleton'),
    ).toHaveLength(4);
  },
};
