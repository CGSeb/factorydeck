import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import type { AskForChanges } from './pull-request-api.ts';
import { COMMENT_URL } from './pull-request-fixtures.ts';
import { never } from './questions-fixtures.ts';
import {
  ISSUE,
  COMMENT,
  PullRequestFrame,
  PullRequestHarness,
  asking,
  openAsk,
  pullRequestArgs,
  send,
} from '../test/pull-request-story.tsx';

const meta = {
  title: 'PullRequestBlock/Ask for changes',
  component: PullRequestHarness,
  decorators: [
    (Story) => (
      <PullRequestFrame>
        <Story />
      </PullRequestFrame>
    ),
  ],
  args: pullRequestArgs(),
} satisfies Meta<typeof PullRequestHarness>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AskOpen: Story = {
  name: 'Ask for changes open',
  play: async ({ canvasElement }) => {
    const canvas = await openAsk(canvasElement);
    const area = canvas.getByRole('textbox', { name: 'What should change?' });
    await expect(area).toHaveFocus();
    await expect(area).toHaveAttribute('rows', '8');
    await expect(canvas.getByRole('button', { name: 'Send' })).toBeDisabled();
    await userEvent.type(area, '   ');
    await expect(canvas.getByRole('button', { name: 'Send' })).toBeDisabled();
    await userEvent.type(area, COMMENT);
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await expect(canvas.queryByRole('textbox')).toBeNull();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Ask for changes' }),
    );
    await expect(
      canvas.getByRole('textbox', { name: 'What should change?' }),
    ).toHaveValue(`   ${COMMENT}`);
  },
};

export const Sending: Story = {
  args: { askForChanges: fn<AskForChanges>(() => never()) },
  play: async ({ canvasElement }) => {
    const canvas = await send(canvasElement);
    await expect(
      canvas.getByRole('button', { name: 'Sending…' }),
    ).toBeDisabled();
    await expect(canvas.getByRole('textbox')).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Merge' })).toBeDisabled();
    await expect(
      canvas.getByRole('button', { name: 'Ask for changes' }),
    ).toBeDisabled();
  },
};

export const Sent: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = await send(canvasElement);
    await expect(args.askForChanges).toHaveBeenCalledWith(ISSUE, COMMENT);
    const link = await canvas.findByRole('link', { name: 'Open the job' });
    await expect(link).toHaveAttribute('href', '/jobs/180');
    await waitFor(() => expect(link).toHaveFocus());
    await expect(canvasElement).toHaveTextContent(
      'Comment posted. A job will address it on the pull request.',
    );
    await expect(canvas.queryByRole('textbox')).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Merge' })).toBeDisabled();
  },
};

export const Refused: Story = {
  args: {
    askForChanges: asking({
      status: 'refused',
      message: 'Issue #71 already has a job',
      jobId: 176,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = await send(canvasElement);
    await expect(
      await canvas.findByText(/Issue #71 already has a job/),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Open its job' }),
    ).toHaveAttribute('href', '/jobs/176');
    await expect(canvas.getByRole('textbox')).toHaveValue(COMMENT);
  },
};

export const PostedWithoutJob: Story = {
  name: 'Posted but no job queued',
  args: {
    askForChanges: asking({
      status: 'refused',
      message:
        'Your comment is posted, but no job was queued: the database did not answer.',
      commentUrl: COMMENT_URL,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = await send(canvasElement);
    await expect(
      await canvas.findByRole('link', { name: 'See your comment ↗' }),
    ).toHaveAttribute('href', COMMENT_URL);
    await expect(canvasElement).toHaveTextContent(
      'Your comment is posted, but no job was queued: the database did not answer.',
    );
    await expect(canvas.getByRole('textbox')).toHaveValue('');
  },
};
