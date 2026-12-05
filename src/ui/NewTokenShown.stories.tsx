import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { TokenShown } from './NewTokenShown.tsx';
import { STORY_TOKEN } from './runner-tokens-fixtures.ts';
import { RUNNERS_ORIGIN } from './runners-fixtures.ts';

const meta = {
  component: TokenShown,
  args: {
    created: { id: 9, name: 'build-fleet-2', token: STORY_TOKEN },
    titleId: 'title',
    textId: 'text',
    origin: RUNNERS_ORIGIN,
    copy: fn(() => Promise.resolve()),
    onClose: fn(),
  },
} satisfies Meta<typeof TokenShown>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Shown: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText('Token')).toHaveValue(STORY_TOKEN);
    await expect(
      canvas.getByText('Copy it now: it is not shown again.'),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Done' }));
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
};
