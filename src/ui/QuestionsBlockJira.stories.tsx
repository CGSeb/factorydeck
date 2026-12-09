import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, within } from 'storybook/test';
import { JIRA_SHOWN, QUESTIONS_NOW } from './questions-fixtures.ts';
import { QuestionsBlock } from './QuestionsBlock.tsx';
import type { Questions } from './use-questions.ts';

const COMMENT_URL =
  'https://example.atlassian.net/browse/ABC-4?focusedCommentId=200041';

const view: Questions['view'] =
  JIRA_SHOWN.status === 'ok'
    ? {
        state: 'ok',
        questions: JIRA_SHOWN.questions,
        gitHost: JIRA_SHOWN.gitHost,
        tracker: JIRA_SHOWN.tracker,
      }
    : { state: 'loading' };

const questions: Questions = {
  shown: true,
  view,
  text: '',
  sending: false,
  refusal: null,
  posted: null,
  headerJob: undefined,
  setText: fn(),
  send: fn(),
  retry: fn(),
  scrollOnce: () => false,
};

const meta = {
  title: 'QuestionsBlock/Jira',
  component: QuestionsBlock,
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
    issue: { project: '/home/dev/example-jira', reference: 'ABC-4' },
    questions,
    kind: 'feature',
    issueUrl: 'https://example.atlassian.net/browse/ABC-4',
    job: null,
    now: QUESTIONS_NOW,
  },
} satisfies Meta<typeof QuestionsBlock>;

export default meta;

type Story = StoryObj<typeof meta>;

export const JiraTicket: Story = {
  name: 'Questions of a Jira ticket',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = await canvas.findByRole('link', { name: 'Open in Jira ↗' });
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('href', COMMENT_URL);
    await expect(canvasElement).toHaveTextContent('@Factory Agent');
    await expect(
      canvas.getByText(
        'Are presets shared with the whole team, or kept per person?',
      ),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'https://example.com/docs/filters' }),
    ).toHaveAttribute('href', 'https://example.com/docs/filters');
    await expect(
      canvas.getByRole('textbox', { name: 'Your answer' }),
    ).toBeVisible();
  },
};
