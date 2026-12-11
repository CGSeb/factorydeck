import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { ButtonLabel } from './ButtonLabel.tsx';
import { surfaceFrame } from './story-frame.ts';
import { reducedMotionFrame } from './story-motion.ts';

type Kind = 'primary' | 'ghost' | 'danger';
type Size = 'default' | 'page';

const KIND_PROPS: Record<Kind, Record<string, string>> = {
  primary: { 'data-primary': 'true' },
  ghost: {},
  danger: { 'data-danger': 'true' },
};

const KIND_NAMES: Record<Kind, string> = {
  primary: 'Primary',
  ghost: 'Ghost',
  danger: 'Danger',
};

function KindButton({
  kind,
  waiting,
}: {
  kind: Kind;
  waiting: boolean;
}): ReactElement {
  return (
    <button
      type="button"
      className="fd-control fd-dialog-button"
      disabled={waiting}
      {...KIND_PROPS[kind]}
    >
      <ButtonLabel
        label={KIND_NAMES[kind]}
        waitingLabel={`${KIND_NAMES[kind]} is waiting…`}
        waiting={waiting}
      />
    </button>
  );
}

function Buttons({
  size,
  waiting,
}: {
  size: Size;
  waiting: boolean;
}): ReactElement {
  const buttons = (['primary', 'ghost', 'danger'] as const).map((kind) => (
    <KindButton key={kind} kind={kind} waiting={waiting} />
  ));
  return (
    <div
      className={size === 'page' ? 'fd-job-buttons' : 'fd-dialog-actions'}
      style={{ justifyContent: 'flex-start', marginTop: 0 }}
    >
      {buttons}
    </div>
  );
}

const meta = {
  title: 'Components/Buttons',
  component: Buttons,
  decorators: [surfaceFrame],
  args: { size: 'default', waiting: false },
} satisfies Meta<typeof Buttons>;

export default meta;

type Story = StoryObj<typeof meta>;

function button(canvasElement: HTMLElement, name: string): HTMLElement {
  return within(canvasElement).getByRole('button', { name });
}

export const AtRest: Story = {
  play: async ({ canvasElement }) => {
    for (const name of ['Primary', 'Ghost', 'Danger']) {
      await expect(button(canvasElement, name)).toBeEnabled();
    }
    await expect(button(canvasElement, 'Primary')).toHaveAttribute(
      'data-primary',
      'true',
    );
    await expect(button(canvasElement, 'Danger')).toHaveAttribute(
      'data-danger',
      'true',
    );
  },
};

export const Pressed: Story = {
  play: async ({ canvasElement }) => {
    const primary = button(canvasElement, 'Primary');
    await userEvent.pointer({ keys: '[MouseLeft>]', target: primary });
    await expect(primary).toBeEnabled();
  },
};

export const Waiting: Story = {
  args: { waiting: true },
  play: async ({ canvasElement }) => {
    const waiting = button(canvasElement, 'Primary is waiting…');
    await expect(waiting).toBeDisabled();
    await expect(waiting).toHaveTextContent(/^Primary is waiting…$/);
    await expect(waiting.querySelector('.fd-button-label')).toHaveAttribute(
      'data-other',
      'Primary',
    );
  },
};

export const AtRestKeepsTheWaitingWidth: Story = {
  play: async ({ canvasElement }) => {
    const primary = button(canvasElement, 'Primary');
    await expect(primary).toHaveTextContent(/^Primary$/);
    await expect(primary.querySelector('.fd-button-label')).toHaveAttribute(
      'data-other',
      'Primary is waiting…',
    );
  },
};

export const PageActions: Story = {
  args: { size: 'page' },
};

export const PageActionsPressed: Story = {
  args: { size: 'page' },
  play: async ({ canvasElement }) => {
    const ghost = button(canvasElement, 'Ghost');
    await userEvent.pointer({ keys: '[MouseLeft>]', target: ghost });
    await expect(ghost).toBeEnabled();
  },
};

export const PageActionsWaiting: Story = {
  args: { size: 'page', waiting: true },
};

export const Dark: Story = {
  globals: { theme: 'dark' },
};

export const DarkPageActionsWaiting: Story = {
  args: { size: 'page', waiting: true },
  globals: { theme: 'dark' },
};

export const ReducedMotionPressed: Story = {
  decorators: [reducedMotionFrame],
  play: async ({ canvasElement }) => {
    const danger = button(canvasElement, 'Danger');
    await userEvent.pointer({ keys: '[MouseLeft>]', target: danger });
    await expect(danger).toBeEnabled();
  },
};
