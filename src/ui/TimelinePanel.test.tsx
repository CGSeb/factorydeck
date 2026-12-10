// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { userEvent } from 'storybook/test';
import { afterEach, describe, expect, it } from 'vitest';
import type { FeatureDetail } from '../features/types.ts';
import type { ReportMilestone } from '../git-host/types.ts';
import { formatDateTime } from './format.ts';
import { TimelinePanel } from './IssueParts.tsx';
import { readyIssue } from './ready-issue-fixtures.ts';
import { unstartedFeature } from './without-sessions-fixtures.ts';

const FIRST_AT = '2026-11-20T10:00:00.000Z';
const SECOND_AT = '2026-11-21T10:00:00.000Z';

function report(
  at: string,
  number: number,
  body: string | null,
): ReportMilestone {
  return {
    kind: 'report',
    at,
    request: {
      number,
      url: `https://git.example.com/demo/pull/${String(number)}`,
    },
    score: 64,
    threshold: 80,
    refused: true,
    reasons: ['below-threshold'],
    body,
    commentUrl: null,
  };
}

function featureWith(
  milestones: ReportMilestone[],
  sessions = 0,
): FeatureDetail {
  return {
    ...unstartedFeature,
    detail: readyIssue(72, 'CSV import', milestones),
    allTime: { sessions, lastAt: null },
  };
}

function Panel({ feature }: { feature: FeatureDetail }): ReactElement {
  return (
    <MemoryRouter>
      <TimelinePanel feature={feature} kind="bug" steps={[]} />
    </MemoryRouter>
  );
}

function detailsOf(at: string): HTMLElement {
  return screen.getByRole('button', {
    name: `Details of the serenity report of ${formatDateTime(at)}`,
  });
}

async function openFirst(feature: FeatureDetail) {
  const view = render(<Panel feature={feature} />);
  await userEvent.click(detailsOf(FIRST_AT));
  return view;
}

describe('serenity report details on refresh', () => {
  afterEach(cleanup);

  it('keeps the dialog on the same report and shows its latest text', async () => {
    const { rerender } = await openFirst(
      featureWith([
        report(FIRST_AT, 57, 'First text'),
        report(SECOND_AT, 58, 'Other'),
      ]),
    );
    expect(screen.getByRole('dialog').textContent).toContain('First text');
    rerender(
      <Panel
        feature={featureWith(
          [report(SECOND_AT, 58, 'Other'), report(FIRST_AT, 57, 'Edited text')],
          1,
        )}
      />,
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Edited text');
    expect(within(dialog).getByRole('link', { name: '#57' })).toBeTruthy();
  });

  it('closes the dialog when its report is gone', async () => {
    const { rerender } = await openFirst(
      featureWith([report(FIRST_AT, 57, 'First text')]),
    );
    rerender(<Panel feature={featureWith([report(SECOND_AT, 57, 'Later')])} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(
      <Panel feature={featureWith([report(FIRST_AT, 57, 'First text')])} />,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes the dialog when the same time belongs to another request', async () => {
    const { rerender } = await openFirst(
      featureWith([report(FIRST_AT, 57, 'First text')]),
    );
    rerender(
      <Panel feature={featureWith([report(FIRST_AT, 58, 'First text')])} />,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes the dialog when its report has lost its text', async () => {
    const { rerender } = await openFirst(
      featureWith([report(FIRST_AT, 57, 'First text')]),
    );
    rerender(<Panel feature={featureWith([report(FIRST_AT, 57, null)])} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Details/ })).toBeNull();
  });
});
