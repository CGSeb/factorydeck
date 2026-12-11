import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, within } from 'storybook/test';
import {
  JOB_NOW,
  answering,
  eventsOf,
  jobLoaderOf,
  okView,
  runningJob,
} from './job-fixtures.ts';
import { JobPage } from './JobPage.tsx';
import type { Job } from './jobs-api.ts';
import {
  answerBugKindJob,
  answerFeatureKindJob,
  buildKindJob,
  changesKindJob,
  fixKindJob,
} from './jobs-fixtures.ts';

const meta = {
  title: 'JobPage/Kinds',
  component: JobPage,
  args: {
    loadJob: jobLoaderOf(okView(runningJob)),
    loadRunEvents: eventsOf([], false),
    cancelJob: answering(runningJob),
    rerunJob: answering(runningJob),
    now: JOB_NOW,
  },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/jobs/3?project=example-app']}>
        <Routes>
          <Route path="/jobs/:id" element={<Story />} />
        </Routes>
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof JobPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function kindStory(item: Job, heading: string, linked: string): Story {
  return {
    args: { loadJob: jobLoaderOf(okView({ ...item, id: 3 })) },
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const title = await canvas.findByRole('heading', { level: 1 });
      await expect(title).toHaveTextContent(heading);
      const links = within(title).getAllByRole('link');
      await expect(links.map((link) => link.textContent)).toEqual([linked]);
    },
  };
}

const TITLED = 'Lost filter (#50)';
const LINKED = 'Lost filter';

export const BuildKind: Story = {
  name: 'Build job',
  ...kindStory(buildKindJob, `Build ${TITLED}`, LINKED),
};

export const FixKind: Story = {
  name: 'Fix job',
  ...kindStory(fixKindJob, `Fix ${TITLED}`, LINKED),
};

export const AnswerAndFixKind: Story = {
  name: 'Answer job on a bug',
  ...kindStory(answerBugKindJob, `Answer and fix ${TITLED}`, LINKED),
};

export const AnswerAndBuildKind: Story = {
  name: 'Answer job on a feature',
  ...kindStory(answerFeatureKindJob, `Answer and build ${TITLED}`, LINKED),
};

export const ChangesKind: Story = {
  name: 'Changes job',
  ...kindStory(changesKindJob, `Changes on #7 for ${TITLED}`, LINKED),
};

export const FixKindWithoutTitle: Story = {
  name: 'Fix job without a collected title',
  ...kindStory(
    { ...fixKindJob, issue: { number: 50, reference: '50', title: null } },
    'Fix #50',
    '#50',
  ),
};

export const ChangesKindWithoutTitle: Story = {
  name: 'Changes job without a collected title',
  ...kindStory(
    { ...changesKindJob, issue: { number: 50, reference: '50', title: null } },
    'Changes on #7 for #50',
    '#50',
  ),
};
