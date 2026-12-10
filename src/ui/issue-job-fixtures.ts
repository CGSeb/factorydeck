import { within } from 'storybook/test';
import type { IssueJobLine } from '../features/types.ts';
import { versionedBug } from './bug-detail-fixtures.ts';
import { RUNNING_JOB } from './build-fixtures.ts';
import { featureResponse } from './feature-detail-fixtures.ts';
import { APP } from './feature-fixtures.ts';
import type { LoadFeature } from './features-api.ts';

export const NOW = new Date('2026-12-01T12:00:00.000Z');

export function entry(
  kind: 'features' | 'bugs',
  number: number,
  extra = '',
): string {
  return `/${kind}/${String(number)}?project=${encodeURIComponent(APP)}&period=all${extra}`;
}

export function line(
  values: Partial<IssueJobLine> & { id: number },
): IssueJobLine {
  return {
    kind: 'build',
    state: 'succeeded',
    cancelRequested: false,
    pullRequest: null,
    queuedAt: '2026-12-01T10:00:00.000Z',
    endedAt: '2026-12-01T11:48:00.000Z',
    pausedUntil: null,
    ...values,
  };
}

export async function jobsValue(
  canvasElement: HTMLElement,
): Promise<HTMLElement> {
  const term = await within(canvasElement).findByText('Jobs', {
    selector: 'dt',
  });
  const value = term.nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error('No Jobs value');
  return value;
}

export function jobLinks(value: HTMLElement): (string | null)[][] {
  return within(value)
    .queryAllByRole('link')
    .map((link) => [link.textContent, link.getAttribute('href')]);
}

const [firstVersion, secondVersion, latestVersion] = versionedBug;

export function bugLoader(): LoadFeature {
  const versions = [
    firstVersion === undefined
      ? undefined
      : {
          ...firstVersion,
          job: { ...RUNNING_JOB, id: 62, kind: 'fix' as const },
          jobs: [
            line({
              id: 60,
              kind: 'fix',
              state: 'failed',
              queuedAt: '2026-11-11T09:00:00.000Z',
              endedAt: '2026-11-11T10:00:00.000Z',
            }),
          ],
        },
    secondVersion === undefined
      ? undefined
      : {
          ...secondVersion,
          job: { ...RUNNING_JOB, id: 62, kind: 'fix' as const },
          jobs: [],
        },
    latestVersion === undefined
      ? undefined
      : {
          ...latestVersion,
          job: { ...RUNNING_JOB, id: 62, kind: 'fix' as const },
          jobs: [
            line({
              id: 62,
              kind: 'fix',
              state: 'running',
              queuedAt: '2026-12-01T11:00:00.000Z',
              endedAt: null,
            }),
          ],
        },
  ];
  return (_key, _filters, version) => {
    const found = versions[(version ?? versions.length) - 1];
    return Promise.resolve(
      found === undefined
        ? { status: 'not-found', refreshSeconds: 3600 }
        : featureResponse(found),
    );
  };
}
