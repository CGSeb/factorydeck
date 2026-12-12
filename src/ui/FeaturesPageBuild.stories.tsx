import type { Meta, StoryObj } from '@storybook/react-vite';
import { type Mock, expect, fn, userEvent, within } from 'storybook/test';
import type { IssueJob } from '../runners/job-types.ts';
import type { FeatureRow } from '../features/types.ts';
import type { BuildIssue } from './build-api.ts';
import {
  buildingRow,
  fixingBugRow,
  needsSpecRow,
  pausedRow,
  queuedAnswer,
  queuedWaitingRow,
  readyBugRow,
  readyRow,
  secondReadyRow,
  waitingRow,
} from './build-fixtures.ts';
import { APP, featuresLoaderOf } from './feature-fixtures.ts';
import type { LoadFeatures } from './features-api.ts';
import { FeaturesPage } from './FeaturesPage.tsx';
import { routed } from './features-story.ts';

const ROWS: FeatureRow[] = [
  readyRow,
  secondReadyRow,
  needsSpecRow,
  readyBugRow,
  waitingRow,
  buildingRow,
  fixingBugRow,
  queuedWaitingRow,
  pausedRow,
];

function queueing(): {
  loadFeatures: LoadFeatures;
  buildIssue: Mock<BuildIssue>;
} {
  const queued = new Set<string>();
  return {
    loadFeatures: (...args) =>
      featuresLoaderOf(
        ROWS.map((row) =>
          queued.has(row.reference)
            ? { ...row, job: queuedAnswerJob(row.reference) }
            : row,
        ),
        true,
      )(...args),
    buildIssue: fn<BuildIssue>((key) => {
      queued.add(key.reference);
      return Promise.resolve(queuedAnswer(key));
    }),
  };
}

function queuedAnswerJob(reference: string): IssueJob {
  const answer = queuedAnswer({ project: APP, reference });
  if (answer.status !== 'queued') throw new Error('Not queued');
  return answer.job;
}

const meta = {
  title: 'FeaturesPage/Build',
  component: FeaturesPage,
  args: {
    loadFeatures: featuresLoaderOf(ROWS, true),
    buildIssue: fn<BuildIssue>((key) => Promise.resolve(queuedAnswer(key))),
  },
  decorators: [routed('/features?period=all')],
} satisfies Meta<typeof FeaturesPage>;

export default meta;

type Story = StoryObj<typeof meta>;

async function rowOf(
  canvasElement: HTMLElement,
  number: number,
): Promise<HTMLElement> {
  const header = await within(canvasElement).findByRole('rowheader', {
    name: new RegExp(`\\(#${String(number)}\\)`),
  });
  const row = header.closest('tr');
  if (row === null) throw new Error(`No row for #${String(number)}`);
  return row;
}

function jobCellOf(row: HTMLElement): HTMLElement {
  const cell = row.querySelector<HTMLElement>('.fd-build-cell');
  if (cell === null) throw new Error('No job cell');
  return cell;
}

export const BuildOnReadyRows: Story = {
  name: 'Build on Ready rows',
  args: queueing(),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      (await canvas.findAllByRole('columnheader', { name: 'Job' }))[0],
    ).toBeInTheDocument();
    const ready = jobCellOf(await rowOf(canvasElement, 60));
    await userEvent.click(
      within(ready).getByRole('button', { name: 'Build issue #60' }),
    );
    await expect(args.buildIssue).toHaveBeenCalledWith({
      project: readyRow.project,
      reference: '60',
    });
    const queued = await within(ready).findByRole('link', {
      name: 'Queued job of issue #60',
    });
    await expect(queued).toHaveAttribute('href', '/jobs/160');
    await expect(
      within(jobCellOf(await rowOf(canvasElement, 61))).getByRole('button', {
        name: 'Build issue #61',
      }),
    ).toBeEnabled();
  },
};

export const RowsWithoutButton: Story = {
  name: 'Rows without a Build button',
  play: async ({ canvasElement }) => {
    const spec = jobCellOf(await rowOf(canvasElement, 62));
    await expect(within(spec).queryByRole('button')).toBeNull();
    await expect(within(spec).queryByRole('link')).toBeNull();
  },
};

export const JobBadges: Story = {
  name: 'Building, Fixing and Queued badges',
  play: async ({ canvasElement }) => {
    for (const [number, name, tone] of [
      [65, 'Building job of issue #65', 'info'],
      [66, 'Fixing job of issue #66', 'info'],
      [67, 'Queued job of issue #67', 'warning'],
    ] as const) {
      const cell = jobCellOf(await rowOf(canvasElement, number));
      await expect(within(cell).queryByRole('button')).toBeNull();
      await expect(within(cell).getByRole('link', { name })).toHaveAttribute(
        'data-tone',
        tone,
      );
    }
  },
};

export const PausedRow: Story = {
  name: 'Paused badge on a row',
  play: async ({ canvasElement }) => {
    const cell = jobCellOf(await rowOf(canvasElement, 68));
    const badge = within(cell).getByRole('link', {
      name: 'Paused job of issue #68',
    });
    await expect(badge).toHaveTextContent('Paused');
    await expect(badge).toHaveAttribute('href', '/jobs/37');
    await expect(badge).toHaveAttribute('data-tone', 'warning');
  },
};

export const FixOnReadyBugRow: Story = {
  name: 'Fix on a Ready bug row',
  args: queueing(),
  play: async ({ canvasElement }) => {
    const cell = jobCellOf(await rowOf(canvasElement, 63));
    await expect(
      within(cell).queryByRole('button', { name: /^Build/ }),
    ).toBeNull();
    await userEvent.click(
      within(cell).getByRole('button', { name: 'Fix bug #63' }),
    );
    await expect(
      await within(cell).findByRole('link', {
        name: 'Queued job of issue #63',
      }),
    ).toBeInTheDocument();
  },
};

export const WaitingReadyRow: Story = {
  name: 'Build on a waiting Ready row',
  play: async ({ canvasElement }) => {
    const cell = jobCellOf(await rowOf(canvasElement, 64));
    await expect(
      within(cell).getByRole('button', { name: 'Build issue #64' }),
    ).toHaveAttribute('title', 'Starts once #12 +1 is merged or closed');
  },
};

export const QueuingRow: Story = {
  name: 'Queuing… while the request runs',
  args: {
    buildIssue: fn<BuildIssue>(() => new Promise(() => undefined)),
  },
  play: async ({ canvasElement }) => {
    const cell = jobCellOf(await rowOf(canvasElement, 60));
    await userEvent.click(
      within(cell).getByRole('button', { name: 'Build issue #60' }),
    );
    const button = within(cell).getByRole('button', {
      name: 'Build issue #60',
    });
    await expect(button).toBeDisabled();
    await expect(button).toHaveTextContent('Queuing…');
  },
};

export const RefusedRow: Story = {
  name: 'Refusal in the Job cell',
  args: {
    buildIssue: fn<BuildIssue>(() =>
      Promise.resolve({
        status: 'refused',
        message: 'Database unreachable. Try again in a moment.',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const cell = jobCellOf(await rowOf(canvasElement, 60));
    await userEvent.click(
      within(cell).getByRole('button', { name: 'Build issue #60' }),
    );
    await expect(await within(cell).findByRole('alert')).toHaveTextContent(
      'Database unreachable. Try again in a moment.',
    );
    await expect(
      within(cell).getByRole('button', { name: 'Build issue #60' }),
    ).toBeEnabled();
  },
};
