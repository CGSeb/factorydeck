import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import {
  JOB_NOW,
  cancelledJob,
  failedJob,
  failedRun,
  finishedJob,
  finishedRun,
  run,
  runningJob,
  waitingJobView,
} from './job-fixtures.ts';
import type { Job } from './job-api.ts';
import { EarlierRunLine, JobDetails, JobResult } from './JobDetails.tsx';

const REPORT = [
  '## Build report',
  '',
  'Built **two** issues; one needs a person.',
  '',
  '| Issue | Pull request | Score | Outcome |',
  '| ----- | ------------ | ----- | ------- |',
  '| #41 · Export the board | #52 | 92 | merged |',
  '| #43 · Show the runner version | #54 | 71 | handed to the person: feat/043-show-the-runner-version-on-the-runners-page |',
  '',
  '- Worktrees removed',
  '- [x] Checks pass',
  '- [ ] Product page reviewed',
  '',
  'Run `pnpm check` again after the rebase:',
  '',
  '```',
  'git fetch origin main && git rebase origin/main && pnpm check --reporter=verbose ./a/very/long/path/that/does/not/break/anywhere.ts',
  '```',
  '',
  'Details in the [pull request](https://example.com/pulls/54).',
].join('\n');

const PLAIN = [
  'Opened the pull request #52.',
  'Branch feat/<NNN>-export-the-board, as the convention says.',
  '',
  'The checks pass.',
].join('\n');

const UNSAFE = [
  'Keep <b>bold</b> and <script>window.ran = true</script> as typed.',
  '',
  '[A script link](javascript:alert(1))',
  '',
  '![Board screenshot](https://example.com/board.png)',
].join('\n');

function withResult(result: string): Job {
  return { ...finishedJob, result };
}

function resultBlock(canvasElement: HTMLElement): HTMLElement {
  const block = within(canvasElement)
    .getByRole('heading', { name: 'Result' })
    .closest('section');
  if (block === null) throw new Error('No Result block');
  return block;
}

const meta = {
  component: JobDetails,
  args: { job: runningJob, runs: [run(3)], run: run(3), now: JOB_NOW },
} satisfies Meta<typeof JobDetails>;

export default meta;

type Story = StoryObj<typeof meta>;

function lifeSteps(canvasElement: HTMLElement): string[] {
  const life = within(canvasElement).getByRole('list', {
    name: 'Life of the job',
  });
  return [...life.querySelectorAll('li')].map((step) => step.textContent);
}

const TIME = String.raw`\d{1,2} Mar, \d\d:\d\d`;

export const EveryLifeStep: Story = {
  name: 'Life of the job, every step',
  args: {
    job: finishedJob,
    runs: [{ ...finishedRun, waitedMs: 95_000 }],
    run: { ...finishedRun, waitedMs: 95_000 },
  },
  play: async ({ canvasElement }) => {
    const [queued, running, ended] = lifeSteps(canvasElement);
    await expect(queued).toMatch(new RegExp(`^Queued${TIME}$`));
    await expect(running).toMatch(
      new RegExp(`^Running${TIME} · waited 1 min$`),
    );
    await expect(ended).toMatch(new RegExp(`^Ended${TIME}$`));
    await expect(
      canvasElement.querySelector('[aria-current="step"]'),
    ).toHaveAttribute('data-step', 'ended');
  },
};

export const LifeStepsNotYet: Story = {
  name: 'Life of the job, steps not reached',
  args: { job: waitingJobView, runs: [], run: undefined },
  play: async ({ canvasElement }) => {
    const [queued, running, ended] = lifeSteps(canvasElement);
    await expect(queued).toMatch(new RegExp(`^Queued${TIME}$`));
    await expect(running).toBe('Running—');
    await expect(ended).toBe('Ended—');
  },
};

function text(canvasElement: HTMLElement): string {
  return canvasElement.querySelector('dl.fd-job-facts')?.textContent ?? '';
}

export const Running: Story = {
  play: async ({ canvasElement }) => {
    await expect(text(canvasElement)).toContain('Runnerbuild-box');
    await expect(text(canvasElement)).toContain('Ended—');
    await expect(text(canvasElement)).toContain('Duration29 min');
    await expect(text(canvasElement)).toContain('Waited—Tokens—');
    await expect(within(canvasElement).queryByRole('link')).toBeNull();
  },
};

export const WaitedWithTokens: Story = {
  args: {
    job: finishedJob,
    runs: [
      finishedRun,
      {
        ...finishedRun,
        id: 14,
        attempt: 2,
        waitedMs: 95_000,
        tokens: 1_450_000,
        sessionId: 'a1b2',
      },
    ],
    run: undefined,
  },
  play: async ({ canvasElement }) => {
    await expect(text(canvasElement)).toContain('Waited1 min');
    await expect(text(canvasElement)).toContain('Tokens1.5M');
    await expect(
      within(canvasElement).getByRole('link', { name: '1.5M' }),
    ).toHaveAttribute('href', '/sessions/a1b2');
  },
};

export const EarlierRun: Story = {
  render: () => (
    <EarlierRunLine
      run={run(5, { waitedMs: 125_000, tokens: 1_200_000, sessionId: 'x1' })}
    />
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('p')?.textContent).toBe(
      'Waited 2 min · Tokens 1.2M',
    );
    await expect(
      within(canvasElement).getByRole('link', { name: '1.2M' }),
    ).toHaveAttribute('href', '/sessions/x1');
  },
};

export const EarlierRunWithoutData: Story = {
  render: () => <EarlierRunLine run={run(6)} />,
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('p')?.textContent).toBe(
      'Waited — · Tokens —',
    );
    await expect(within(canvasElement).queryByRole('link')).toBeNull();
  },
};

export const WaitedWithoutSession: Story = {
  args: {
    job: finishedJob,
    runs: [{ ...finishedRun, waitedMs: 0, sessionId: 'gone', tokens: null }],
    run: { ...finishedRun, waitedMs: 0, sessionId: 'gone', tokens: null },
  },
  play: async ({ canvasElement }) => {
    await expect(text(canvasElement)).toContain('Waited0 s');
    await expect(text(canvasElement)).toContain('Tokens—');
    await expect(within(canvasElement).queryByRole('link')).toBeNull();
  },
};

export const Waiting: Story = {
  args: { job: waitingJobView, runs: [], run: undefined },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('Waiting for a runner with codex.'),
    ).toBeVisible();
  },
};

export const Failed: Story = {
  args: { job: failedJob, runs: [failedRun], run: failedRun },
  play: async ({ canvasElement }) => {
    await expect(text(canvasElement)).toContain('Exit code1');
    await expect(text(canvasElement)).toContain('Duration3 min');
  },
};

export const CancelledBeforeAnyRun: Story = {
  args: { job: cancelledJob, runs: [], run: undefined },
  play: async ({ canvasElement }) => {
    await expect(text(canvasElement)).toContain('ReasonCancelled by Grace');
    await expect(text(canvasElement)).toContain('Runner—');
  },
};

export const WithResult: Story = {
  args: { job: finishedJob, runs: [finishedRun], run: finishedRun },
  render: (args) => (
    <>
      <JobDetails {...args} />
      <JobResult job={args.job} />
    </>
  ),
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('heading', { name: 'Result' }),
    ).toBeVisible();
  },
};

export const MarkdownResult: Story = {
  args: { job: withResult(REPORT), runs: [finishedRun], run: finishedRun },
  render: (args) => <JobResult job={args.job} />,
  play: async ({ canvasElement }) => {
    const block = within(resultBlock(canvasElement));
    await expect(
      block.getByRole('heading', { level: 3, name: 'Build report' }),
    ).toBeVisible();
    await expect(block.getByText('two').tagName).toBe('STRONG');
    const table = block.getByRole('region', { name: 'Table' });
    await expect(within(table).getByRole('table')).toBeVisible();
    await expect(
      within(table).getByRole('columnheader', { name: 'Outcome' }),
    ).toBeVisible();
    await expect(block.getAllByRole('listitem')).toHaveLength(3);
    await expect(block.getByText(/☑\s*Checks pass/)).toBeVisible();
    await expect(block.getByText(/☐\s*Product page reviewed/)).toBeVisible();
    await expect(block.getByText('pnpm check').tagName).toBe('CODE');
    await expect(canvasElement.querySelector('pre code')).not.toBeNull();
    const link = block.getByRole('link', { name: 'pull request' });
    await expect(link).toHaveAttribute('href', 'https://example.com/pulls/54');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noreferrer');
  },
};

export const PlainTextResult: Story = {
  args: { job: withResult(PLAIN), runs: [finishedRun], run: finishedRun },
  render: (args) => <JobResult job={args.job} />,
  play: async ({ canvasElement }) => {
    const paragraphs = resultBlock(canvasElement).querySelectorAll('p');
    await expect(paragraphs).toHaveLength(2);
    await expect(paragraphs[0]?.querySelector('br')).not.toBeNull();
    await expect(paragraphs[0]).toHaveTextContent(
      'Branch feat/<NNN>-export-the-board, as the convention says.',
    );
  },
};

export const UnsafeResult: Story = {
  args: { job: withResult(UNSAFE), runs: [finishedRun], run: finishedRun },
  render: (args) => <JobResult job={args.job} />,
  play: async ({ canvasElement }) => {
    const block = resultBlock(canvasElement);
    await expect(block).toHaveTextContent(
      'Keep <b>bold</b> and <script>window.ran = true</script> as typed.',
    );
    await expect(block.querySelector('b, script, img')).toBeNull();
    await expect(block).toHaveTextContent('A script link');
    const links = within(block).getAllByRole('link');
    await expect(links).toHaveLength(1);
    await expect(links[0]).toHaveAccessibleName('Board screenshot');
    await expect(links[0]).toHaveAttribute(
      'href',
      'https://example.com/board.png',
    );
  },
};
