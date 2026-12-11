import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, type ReactNode, useEffect, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { REDUCED_MOTION_QUERY } from '../design/motion.ts';
import { Skeleton, SkeletonSwap } from './Skeleton.tsx';

const frame: Decorator = (Story) => (
  <div
    style={{
      background: 'var(--fd-surface)',
      padding: 'var(--fd-space-5)',
      maxWidth: 640,
      display: 'grid',
      gap: 'var(--fd-space-4)',
    }}
  >
    <h2 style={{ margin: 0, fontSize: 'var(--fd-title-sm)' }}>Features</h2>
    <Story />
  </div>
);

function ReducedMotion({ children }: { children: ReactNode }): ReactNode {
  const [original] = useState(() => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query) =>
      matchMedia(query === REDUCED_MOTION_QUERY ? '(min-width: 0px)' : query);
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

const withReducedMotion: Decorator = (Story) => (
  <ReducedMotion>
    <Story />
  </ReducedMotion>
);

const pageSkeleton = (
  <Skeleton>
    <Skeleton.Line width="45%" />
    <Skeleton.Bar />
    <Skeleton.Row columns={['40%', '15%', '20%']} />
    <Skeleton.Row columns={['35%', '15%', '20%']} />
  </Skeleton>
);

function LoadingFeatures(): ReactElement {
  const [ready, setReady] = useState(false);
  return (
    <div style={{ display: 'grid', gap: 'var(--fd-space-4)' }}>
      <button
        type="button"
        className="fd-control"
        onClick={() => {
          setReady(true);
        }}
      >
        Load
      </button>
      <SkeletonSwap ready={ready} skeleton={pageSkeleton}>
        <div style={{ display: 'grid', gap: 'var(--fd-space-3)' }}>
          <p style={{ margin: 0 }}>12 features, 3 in review</p>
          <p style={{ margin: 0 }}>#14 · Export the weekly report</p>
          <p style={{ margin: 0 }}>#15 · Filter sessions by agent</p>
        </div>
      </SkeletonSwap>
    </div>
  );
}

const meta = {
  title: 'Components/Skeleton',
  component: Skeleton,
  decorators: [frame],
  args: { children: null },
} satisfies Meta<typeof Skeleton>;

export default meta;

type Story = StoryObj<typeof meta>;

async function expectOneStatus(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  await expect(canvas.getAllByRole('status', { name: 'Loading' })).toHaveLength(
    1,
  );
}

export const Line: Story = {
  args: {
    children: (
      <>
        <Skeleton.Line width="60%" />
        <Skeleton.Line width="35%" />
      </>
    ),
  },
  play: async ({ canvasElement }) => {
    await expectOneStatus(canvasElement);
  },
};

export const Row: Story = {
  args: {
    children: (
      <>
        <Skeleton.Row columns={['40%', '15%', '20%']} />
        <Skeleton.Row columns={['30%', '15%', '20%']} />
        <Skeleton.Row columns={['45%', '15%', '20%']} />
      </>
    ),
  },
  play: async ({ canvasElement }) => {
    await expectOneStatus(canvasElement);
  },
};

export const Card: Story = {
  args: {
    children: (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 'var(--fd-space-3)',
        }}
      >
        <Skeleton.Card />
        <Skeleton.Card />
        <Skeleton.Card />
      </div>
    ),
  },
  play: async ({ canvasElement }) => {
    await expectOneStatus(canvasElement);
  },
};

export const Bar: Story = {
  args: {
    children: (
      <>
        <Skeleton.Bar />
        <Skeleton.Bar width="70%" />
      </>
    ),
  },
  play: async ({ canvasElement }) => {
    await expectOneStatus(canvasElement);
  },
};

export const TextInALine: Story = {
  name: 'Text in a line',
  args: {
    children: (
      <p style={{ margin: 0, fontSize: 'var(--fd-text-lg)' }}>
        <Skeleton.Text width="14rem" />
      </p>
    ),
  },
  play: async ({ canvasElement }) => {
    await expectOneStatus(canvasElement);
    const text = canvasElement.querySelector('.fd-skeleton-text');
    await expect(text?.tagName).toBe('SPAN');
    await expect(text).toHaveAttribute('aria-hidden', 'true');
  },
};

export const FadesOutWhenReady: Story = {
  render: () => <LoadingFeatures />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expectOneStatus(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Load' }));
    await expect(canvas.getByText('12 features, 3 in review')).toBeVisible();
    await waitFor(() =>
      expect(canvasElement.querySelector('.fd-skeleton')).toBeNull(),
    );
    await expect(canvas.queryByRole('status')).toBeNull();
  },
};

export const ReducedMotionRemovesAtOnce: Story = {
  decorators: [withReducedMotion],
  render: () => <LoadingFeatures />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expectOneStatus(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Load' }));
    await expect(canvas.getByText('12 features, 3 in review')).toBeVisible();
    await expect(canvasElement.querySelector('.fd-skeleton')).toBeNull();
  },
};
