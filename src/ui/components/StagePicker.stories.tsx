import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { STAGE_GROUPS, type StageGroup } from './StageDot.tsx';
import {
  STAGE_PICKER_LABEL,
  StagePicker,
  StagePickerSkeleton,
} from './StagePicker.tsx';
import { surfaceFrame } from './story-frame.ts';
import { reducedMotionFrame } from './story-motion.ts';

const COUNTS: Record<StageGroup, number> = {
  backlog: 3,
  ready: 6,
  working: 0,
  'in-review': 2,
  merged: 14,
};

function groupsOf(counts: Record<StageGroup, number>) {
  return STAGE_GROUPS.map((group) => ({ group, count: counts[group] }));
}

const meta = {
  title: 'Components/StagePicker',
  component: StagePicker,
  decorators: [
    surfaceFrame,
    (Story) => (
      <div style={{ maxWidth: 900 }}>
        <Story />
      </div>
    ),
  ],
  args: { groups: groupsOf(COUNTS), value: 'ready', onChange: fn() },
} satisfies Meta<typeof StagePicker>;

export default meta;

type Story = StoryObj<typeof meta>;

function buttons(canvasElement: HTMLElement): HTMLElement[] {
  return within(
    within(canvasElement).getByRole('group', { name: STAGE_PICKER_LABEL }),
  ).getAllByRole('button');
}

function pressedOf(canvasElement: HTMLElement): string[] {
  return buttons(canvasElement)
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map((button) => button.getAttribute('aria-label') ?? '');
}

export const ReadyPressed: Story = {
  name: 'Ready pressed',
  play: async ({ canvasElement, args }) => {
    await expect(
      buttons(canvasElement).map((button) => button.getAttribute('aria-label')),
    ).toEqual([
      'Backlog, 3 issues',
      'Ready, 6 issues',
      'Working, 0 issues',
      'In review, 2 issues',
      'Merged, 14 issues',
    ]);
    await expect(pressedOf(canvasElement)).toEqual(['Ready, 6 issues']);
    const [backlog] = buttons(canvasElement);
    await expect(backlog).toHaveTextContent(/^3Backlog$/);
    await expect(backlog).toHaveClass('fd-control');
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Merged, 14 issues' }),
    );
    await expect(args.onChange).toHaveBeenCalledWith('merged');
  },
};

export const BacklogPressed: Story = {
  name: 'Backlog pressed',
  args: { value: 'backlog' },
  play: async ({ canvasElement }) => {
    await expect(pressedOf(canvasElement)).toEqual(['Backlog, 3 issues']);
  },
};

export const WorkingPressed: Story = {
  name: 'Working pressed, at 0',
  args: { value: 'working' },
  play: async ({ canvasElement }) => {
    await expect(pressedOf(canvasElement)).toEqual(['Working, 0 issues']);
  },
};

export const InReviewPressed: Story = {
  name: 'In review pressed',
  args: { value: 'in-review' },
  play: async ({ canvasElement }) => {
    await expect(pressedOf(canvasElement)).toEqual(['In review, 2 issues']);
  },
};

export const MergedPressed: Story = {
  name: 'Merged pressed',
  args: {
    value: 'merged',
    groups: groupsOf({ ...COUNTS, merged: 1 }),
  },
  play: async ({ canvasElement }) => {
    await expect(pressedOf(canvasElement)).toEqual(['Merged, 1 issue']);
  },
};

export const WidthByCount: Story = {
  name: 'Width by count, a group at 0 still there',
  play: async ({ canvasElement }) => {
    await expect(
      buttons(canvasElement).map((button) => button.style.flexGrow),
    ).toEqual(['3', '6', '0', '2', '14']);
    const working = within(canvasElement).getByRole('button', {
      name: 'Working, 0 issues',
    });
    await expect(working).toBeVisible();
    await expect(working).toHaveTextContent(/^0Working$/);
  },
};

export const AllEmpty: Story = {
  name: 'Every group at 0 shares the width',
  args: {
    groups: groupsOf({
      backlog: 0,
      ready: 0,
      working: 0,
      'in-review': 0,
      merged: 0,
    }),
  },
  play: async ({ canvasElement }) => {
    await expect(
      buttons(canvasElement).map((button) => button.style.flexGrow),
    ).toEqual(['1', '1', '1', '1', '1']);
  },
};

export const Wrapping: Story = {
  name: 'Wrapping on a narrow width',
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 300 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(buttons(canvasElement)).toHaveLength(5);
  },
};

export const KeyboardOrder: Story = {
  name: 'One tab stop per stage, in board order',
  play: async ({ canvasElement, args }) => {
    const all = buttons(canvasElement);
    await userEvent.tab();
    for (const button of all) {
      await expect(button).toHaveFocus();
      await userEvent.tab();
    }
    all[2]?.focus();
    await userEvent.keyboard('{ArrowRight}');
    await expect(all[2]).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onChange).toHaveBeenCalledWith('working');
  },
};

export const Loading: Story = {
  render: () => (
    <>
      <h2>Issues by stage</h2>
      <StagePickerSkeleton />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status', { name: 'Loading' })).toBeVisible();
    await expect(
      canvasElement.querySelectorAll('.fd-stage-picker-shape'),
    ).toHaveLength(5);
    await expect(canvas.queryByRole('button')).toBeNull();
  },
};

export const EachStagePressedDark: Story = {
  name: 'Each stage pressed, dark',
  globals: { theme: 'dark' },
  render: (args) => (
    <>
      {STAGE_GROUPS.map((group) => (
        <div key={group} style={{ marginBottom: 'var(--fd-space-4)' }}>
          <StagePicker {...args} value={group} />
        </div>
      ))}
    </>
  ),
  play: async ({ canvasElement }) => {
    const pressed = within(canvasElement)
      .getAllByRole('button', { pressed: true })
      .map((button) => button.getAttribute('aria-label'));
    await expect(pressed).toEqual([
      'Backlog, 3 issues',
      'Ready, 6 issues',
      'Working, 0 issues',
      'In review, 2 issues',
      'Merged, 14 issues',
    ]);
  },
};

export const FillInks: Story = {
  name: 'Each fill names its ink in both themes',
  play: async ({ canvasElement }) => {
    for (const button of buttons(canvasElement)) {
      await expect(button.style.getPropertyValue('--fd-fill')).toMatch(
        /^var\(--fd-stage-/,
      );
      for (const theme of ['light', 'dark']) {
        for (const fill of ['ink', 'hover-ink', 'dim-ink']) {
          await expect(
            button.style.getPropertyValue(`--fd-fill-${fill}-${theme}`),
          ).toMatch(/^#[\da-f]{6}$/);
        }
      }
    }
  },
};

const at360: Story['decorators'] = [
  (Story) => (
    <div style={{ width: 360, maxWidth: '100%' }}>
      <Story />
    </div>
  ),
];

export const WrappedAt360: Story = {
  name: 'Wrapped at 360 px, pressed on the second line',
  args: { value: 'merged' },
  decorators: at360,
  play: async ({ canvasElement }) => {
    await expect(pressedOf(canvasElement)).toEqual(['Merged, 14 issues']);
  },
};

export const WrappedAt360Dark: Story = {
  ...WrappedAt360,
  name: 'Wrapped at 360 px, pressed on the second line, dark',
  globals: { theme: 'dark' },
};

export const FocusOnPressed: Story = {
  name: 'Focus on the pressed button',
  play: async ({ canvasElement }) => {
    await userEvent.tab();
    await userEvent.tab();
    const ready = within(canvasElement).getByRole('button', {
      name: 'Ready, 6 issues',
    });
    await expect(ready).toHaveFocus();
    await expect(ready).toHaveAttribute('aria-pressed', 'true');
  },
};

export const FocusOnPressedDark: Story = {
  ...FocusOnPressed,
  name: 'Focus on the pressed button, dark',
  globals: { theme: 'dark' },
};

export const HoverOnUnpressed: Story = {
  name: 'Hover on a button that is not pressed',
  play: async ({ canvasElement }) => {
    const merged = within(canvasElement).getByRole('button', {
      name: 'Merged, 14 issues',
    });
    await userEvent.hover(merged);
    await expect(merged).toHaveAttribute('aria-pressed', 'false');
  },
};

export const HoverOnUnpressedDark: Story = {
  ...HoverOnUnpressed,
  name: 'Hover on a button that is not pressed, dark',
  globals: { theme: 'dark' },
};

export const ReducedMotion: Story = {
  name: 'Under reduced motion',
  decorators: [reducedMotionFrame],
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Merged, 14 issues' }),
    );
    await expect(args.onChange).toHaveBeenCalledWith('merged');
  },
};
