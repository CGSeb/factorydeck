import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useMemo } from 'react';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { IssueKind } from '../git-host/kind.ts';
import type { IssueJob } from '../runners/job-types.ts';
import { RUNNING_JOB } from './build-fixtures.ts';
import type {
  AnswerQuestions,
  QuestionsOutcome,
  ReadQuestions,
} from './questions-api.ts';
import {
  LINEAR_SHOWN,
  POSTED,
  POSTED_WITH_WARNING,
  QUESTIONS_NOW,
  SHOWN,
} from './questions-fixtures.ts';
import { never } from './never.ts';
import { QuestionsBlock } from './QuestionsBlock.tsx';
import { useQuestions } from './use-questions.ts';

const ISSUE = { project: '/home/dev/example-app', reference: '71' };
const ISSUE_URL = 'https://github.com/example-org/example-app/issues/71';
const COMMENT_URL =
  'https://github.com/example-org/example-app/issues/71#issuecomment-902';
const ANSWER = 'No archived rows, and the ISO date format.';

const noReload = (): void => undefined;

function QuestionsHarness({
  readQuestions,
  answerQuestions,
  kind,
  job,
}: {
  readQuestions: ReadQuestions;
  answerQuestions: AnswerQuestions;
  kind: IssueKind;
  job: IssueJob | null;
}): ReactElement {
  const sources = useMemo(
    () => ({ readQuestions, answerQuestions }),
    [readQuestions, answerQuestions],
  );
  const questions = useQuestions({
    sources,
    issue: ISSUE,
    needsSpec: true,
    data: null,
    reload: noReload,
  });
  return (
    <QuestionsBlock
      issue={ISSUE}
      questions={questions}
      kind={kind}
      issueUrl={ISSUE_URL}
      job={job}
      now={QUESTIONS_NOW}
    />
  );
}

function reading(outcome: QuestionsOutcome): ReadQuestions {
  return fn<ReadQuestions>(() => Promise.resolve(outcome));
}

function answering(
  outcome: Awaited<ReturnType<AnswerQuestions>>,
): AnswerQuestions {
  return fn<AnswerQuestions>(() => Promise.resolve(outcome));
}

const meta = {
  title: 'QuestionsBlock',
  component: QuestionsHarness,
  decorators: [
    (Story) => (
      <MemoryRouter>
        <div style={{ background: 'var(--fd-page)', padding: 24 }}>
          <Story />
        </div>
      </MemoryRouter>
    ),
  ],
  args: {
    readQuestions: reading(SHOWN),
    answerQuestions: answering(POSTED),
    kind: 'feature',
    job: null,
  },
} satisfies Meta<typeof QuestionsHarness>;

export default meta;

type Story = StoryObj<typeof meta>;

async function send(canvasElement: HTMLElement, button: string) {
  const canvas = within(canvasElement);
  await userEvent.type(
    await canvas.findByRole('textbox', { name: 'Your answer' }),
    ANSWER,
  );
  await userEvent.click(canvas.getByRole('button', { name: button }));
  return canvas;
}

export const Shown: Story = {
  name: 'Questions shown',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('heading', { level: 3, name: 'Open questions' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'export spec' }),
    ).toHaveAttribute('href', 'https://example.com/specs/export');
    await expect(
      canvas.getByRole('link', { name: 'Open on GitHub ↗' }),
    ).toHaveAttribute('target', '_blank');
    await expect(canvasElement).toHaveTextContent('@example-bot · 40 min ago');
    await expect(
      canvas.getByRole('button', { name: 'Answer and build' }),
    ).toBeDisabled();
  },
};

export const LinearTicket: Story = {
  name: 'Questions of a Linear ticket',
  args: { readQuestions: reading(LINEAR_SHOWN) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = await canvas.findByRole('link', { name: 'Open in Linear ↗' });
    await expect(link).toHaveAttribute('target', '_blank');
  },
};

export const TypeAndSend: Story = {
  name: 'Type and send an answer',
  play: async ({ canvasElement, args }) => {
    const canvas = await send(canvasElement, 'Answer and build');
    await expect(args.answerQuestions).toHaveBeenCalledWith(ISSUE, ANSWER);
    const link = await canvas.findByRole('link', { name: 'Open the job' });
    await expect(link).toHaveAttribute('href', '/jobs/170');
    await waitFor(() => expect(link).toHaveFocus());
  },
};

export const Sending: Story = {
  args: { answerQuestions: fn<AnswerQuestions>(never) },
  play: async ({ canvasElement }) => {
    const canvas = await send(canvasElement, 'Answer and build');
    await expect(
      await canvas.findByRole('button', { name: 'Sending…' }),
    ).toBeDisabled();
    await expect(
      canvas.getByRole('textbox', { name: 'Your answer' }),
    ).toBeDisabled();
  },
};

export const Posted: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await send(canvasElement, 'Answer and build');
    await expect(await canvas.findByRole('status')).toHaveTextContent(
      'Answer posted. A job will write it into the spec and build the issue. Open the job',
    );
    await expect(canvas.queryByRole('textbox')).toBeNull();
  },
};

export const PostedWithWarning: Story = {
  name: 'Posted with the labels warning',
  args: { answerQuestions: answering(POSTED_WITH_WARNING) },
  play: async ({ canvasElement }) => {
    const canvas = await send(canvasElement, 'Answer and build');
    await expect(
      await canvas.findByText(
        'Your answer is posted, but the labels could not be changed: Bad token',
      ),
    ).toBeVisible();
  },
};

export const Refused: Story = {
  args: {
    answerQuestions: answering({
      status: 'refused',
      message: 'Issue #71 is not waiting for a spec answer',
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = await send(canvasElement, 'Answer and build');
    await waitFor(() =>
      expect(canvas.getByRole('alert')).toHaveTextContent(
        'Issue #71 is not waiting for a spec answer',
      ),
    );
    await expect(
      canvas.getByRole('textbox', { name: 'Your answer' }),
    ).toHaveValue(ANSWER);
    await waitFor(() =>
      expect(
        canvas.getByRole('button', { name: 'Answer and build' }),
      ).toHaveFocus(),
    );
  },
};

export const RefusedWithJob: Story = {
  name: 'Refused with Open its job',
  args: {
    answerQuestions: answering({
      status: 'refused',
      message: 'Issue #71 already has a job',
      jobId: 31,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = await send(canvasElement, 'Answer and build');
    await expect(
      await canvas.findByRole('link', { name: 'Open its job' }),
    ).toHaveAttribute('href', '/jobs/31');
  },
};

export const RefusedAfterPosting: Story = {
  name: 'Refused with See your answer',
  args: {
    answerQuestions: answering({
      status: 'refused',
      message: 'Database unreachable. Try again in a moment.',
      commentUrl: COMMENT_URL,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = await send(canvasElement, 'Answer and build');
    await expect(
      await canvas.findByRole('link', { name: 'See your answer ↗' }),
    ).toHaveAttribute('href', COMMENT_URL);
    await expect(
      canvas.getByRole('textbox', { name: 'Your answer' }),
    ).toHaveValue('');
  },
};

export const JobWorking: Story = {
  name: 'A job already working',
  args: { job: RUNNING_JOB },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('A job is already working on this issue.', {
        exact: false,
      }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Building' }),
    ).toHaveAttribute('href', '/jobs/32');
    await expect(canvas.queryByRole('textbox')).toBeNull();
  },
};

export const NoQuestions: Story = {
  name: 'No questions',
  args: {
    readQuestions: reading({
      status: 'ok',
      questions: null,
      gitHost: null,
      tracker: null,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('link', { name: 'Open the issue ↗' }),
    ).toHaveAttribute('href', ISSUE_URL);
    await expect(canvasElement).toHaveTextContent(
      'The questions were not found on the issue.',
    );
    await expect(canvas.queryByRole('textbox')).toBeNull();
  },
};

export const Loading: Story = {
  args: { readQuestions: fn<ReadQuestions>(never) },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('Loading the questions…'),
    ).toBeVisible();
  },
};

export const GitHostError: Story = {
  name: 'Git host error with Try again',
  args: {
    readQuestions: reading({ status: 'failed', message: 'Bad token' }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Could not read the questions: Bad token', {
        exact: false,
      }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(args.readQuestions).toHaveBeenCalledTimes(2));
  },
};

export const BugAnswer: Story = {
  name: 'Answer and fix on a bug',
  args: { kind: 'bug' },
  play: async ({ canvasElement }) => {
    const canvas = await send(canvasElement, 'Answer and fix');
    await expect(await canvas.findByRole('status')).toHaveTextContent(
      'A job will write it into the spec and fix the bug.',
    );
  },
};
