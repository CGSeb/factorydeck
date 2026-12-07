// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FeatureDetail, FeatureRow } from '../features/types.ts';
import type { IssueKind } from '../git-host/kind.ts';
import type { BuildIssue } from './build-api.ts';
import {
  HAS_JOB,
  QUEUED_JOB,
  RUNNING_JOB,
  building,
  queuedAnswer,
  queuing,
  readyRow,
  secondReadyRow,
} from './build-fixtures.ts';
import { featureResponse } from './feature-detail-fixtures.ts';
import { featureList } from './feature-fixtures.ts';
import { FeaturePage } from './FeaturePage.tsx';
import type { LoadFeature } from './features-api.ts';
import { OverviewBoard } from './OverviewBoard.tsx';
import { idleFeature } from './without-sessions-fixtures.ts';

afterEach(cleanup);

const NOW = new Date('2026-01-07T09:13:00.000Z');

function board(
  rows: FeatureRow[],
  buildIssue: BuildIssue,
  onBuilt: () => void = vi.fn<() => void>(),
) {
  const view = (list: FeatureRow[]) => (
    <MemoryRouter>
      <OverviewBoard
        features={featureList(list, null)}
        filters={{ period: '7d', project: undefined }}
        kind={null}
        onKindChange={vi.fn<(kind: IssueKind | null) => void>()}
        buildIssue={buildIssue}
        onBuilt={onBuilt}
        now={NOW}
      />
    </MemoryRouter>
  );
  const rendered = render(view(rows));
  return { reload: (list: FeatureRow[]) => rendered.rerender(view(list)) };
}

function cardOf(number: number): HTMLElement {
  const card = screen.getByText(`#${String(number)}`).closest('article');
  if (card === null) throw new Error(`No card #${String(number)}`);
  return card;
}

async function press(button: HTMLElement): Promise<void> {
  await act(async () => {
    fireEvent.click(button);
    await Promise.resolve();
  });
}

describe('Build on a board card', () => {
  it('queues the issue, shows Queued from the answer, then the reloaded job', async () => {
    const { build, calls } = building(queuedAnswer);
    const onBuilt = vi.fn<() => void>();
    const { reload } = board([readyRow], build, onBuilt);
    await press(screen.getByRole('button', { name: 'Build issue #60' }));
    expect(calls).toEqual([{ project: readyRow.project, reference: '60' }]);
    const badge = within(cardOf(60)).getByRole('link', {
      name: 'Queued job of issue #60',
    });
    expect(badge.getAttribute('href')).toBe('/jobs/160');
    expect(document.activeElement).toBe(badge);
    expect(onBuilt).toHaveBeenCalledTimes(1);
    reload([{ ...readyRow, job: RUNNING_JOB }]);
    expect(
      within(cardOf(60))
        .getByRole('link', { name: 'Building job of issue #60' })
        .getAttribute('href'),
    ).toBe('/jobs/32');
    expect(document.activeElement).toBe(
      within(cardOf(60)).getByRole('link', { name: /job of issue #60/ }),
    );
  });

  it('reads Queuing… and is disabled while the request runs', async () => {
    board([readyRow], queuing().build);
    const button = screen.getByRole('button', { name: 'Build issue #60' });
    await press(button);
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.textContent).toContain('Queuing…');
  });

  it('queues several cards in a row', async () => {
    const { build, calls } = queuing();
    board([readyRow, secondReadyRow], build);
    await press(screen.getByRole('button', { name: 'Build issue #61' }));
    await press(screen.getByRole('button', { name: 'Build issue #60' }));
    expect(calls.map((call) => call.reference)).toEqual(['61', '60']);
  });

  it('shows a refusal under the badges, keeps the focus, and drops it at the next reload', async () => {
    const onBuilt = vi.fn<() => void>();
    const { reload } = board(
      [readyRow],
      building(() => HAS_JOB).build,
      onBuilt,
    );
    const button = screen.getByRole('button', { name: 'Build issue #60' });
    await press(button);
    const alert = within(cardOf(60)).getByRole('alert');
    expect(alert.textContent).toContain(
      'Issue #60 already has a job Open its job',
    );
    expect(
      within(alert)
        .getByRole('link', { name: 'Open its job' })
        .getAttribute('href'),
    ).toBe('/jobs/31');
    expect(document.activeElement).toBe(button);
    expect(onBuilt).toHaveBeenCalledTimes(1);
    reload([{ ...readyRow }]);
    expect(within(cardOf(60)).getByRole('alert')).not.toBeNull();
    reload([{ ...readyRow }]);
    expect(within(cardOf(60)).queryByRole('alert')).toBeNull();
  });

  it('moves the focus to the job link when the reload after a 409 brings the job', async () => {
    const { reload } = board([readyRow], building(() => HAS_JOB).build);
    const button = screen.getByRole('button', { name: 'Build issue #60' });
    await press(button);
    expect(document.activeElement).toBe(button);
    reload([{ ...readyRow, job: QUEUED_JOB }]);
    const link = within(cardOf(60)).getByRole('link', {
      name: 'Queued job of issue #60',
    });
    expect(document.activeElement).toBe(link);
    expect(within(cardOf(60)).getByRole('alert')).not.toBeNull();
  });

  it('shows no button without a way to build', () => {
    render(
      <MemoryRouter>
        <OverviewBoard
          features={featureList(
            [readyRow, { ...secondReadyRow, job: QUEUED_JOB }],
            null,
          )}
          filters={{ period: '7d', project: undefined }}
          kind={null}
          onKindChange={vi.fn<(kind: IssueKind | null) => void>()}
          now={NOW}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: /^Build/ })).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Queued job of issue #61' }),
    ).not.toBeNull();
  });
});

describe('Build on an issue page', () => {
  function page(
    features: FeatureDetail[],
    buildIssue: BuildIssue,
    kind: 'feature' | 'bug' = 'feature',
  ) {
    let index = 0;
    const loadFeature = vi.fn<LoadFeature>(() => {
      const feature = features[Math.min(index, features.length - 1)];
      index += 1;
      return Promise.resolve(
        feature === undefined
          ? { status: 'not-found', refreshSeconds: 3600 }
          : featureResponse(feature),
      );
    });
    render(
      <MemoryRouter
        initialEntries={[
          `/${kind}s/71?project=${encodeURIComponent(idleFeature.project)}&period=all`,
        ]}
      >
        <Routes>
          <Route
            path={`/${kind}s/:reference`}
            element={
              <FeaturePage
                kind={kind}
                loadFeature={loadFeature}
                buildIssue={buildIssue}
                now={NOW}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    return loadFeature;
  }

  it('puts Build after the stage badge, then the job link, and reloads once', async () => {
    const { build, calls } = building(() => ({
      status: 'queued',
      job: QUEUED_JOB,
    }));
    const loadFeature = page(
      [idleFeature, { ...idleFeature, job: RUNNING_JOB }],
      build,
    );
    const button = await screen.findByRole('button', { name: 'Build' });
    const meta = button.parentElement;
    expect(meta?.firstElementChild?.textContent).toContain('Ready');
    expect(button.previousElementSibling).toBe(meta?.firstElementChild);
    expect(loadFeature).toHaveBeenCalledTimes(1);
    await press(button);
    expect(calls).toEqual([{ project: idleFeature.project, reference: '71' }]);
    const link = await screen.findByRole('link', { name: 'Building' });
    expect(link.getAttribute('href')).toBe('/jobs/32');
    expect(document.activeElement).toBe(link);
    expect(loadFeature).toHaveBeenCalledTimes(2);
  });

  it('shows no button on a bug page', async () => {
    page(
      [{ ...idleFeature, kind: 'bug' }],
      building(queuedAnswer).build,
      'bug',
    );
    await screen.findByRole('heading', { name: /Import button/ });
    expect(screen.queryByRole('button', { name: 'Build' })).toBeNull();
  });
});
