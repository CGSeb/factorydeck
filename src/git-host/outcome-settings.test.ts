import { describe, expect, it } from 'vitest';
import { parseFactorySettings } from '../factory/settings.ts';
import { outcomeSettingsOf } from './outcome-settings.ts';

const LABELS = `issues:
  labels:
    ready: agent:ready
    working: agent:working
    needs_spec: agent:needs-spec
    review: agent:review
    blocked: agent:blocked
`;

function settingsWith(extra: string) {
  return outcomeSettingsOf(parseFactorySettings(`${LABELS}${extra}`));
}

describe('build.parallel_workers', () => {
  it('keeps a whole number from 1 to 32', () => {
    for (const value of [1, 3, 32]) {
      expect(
        settingsWith(`build:\n  parallel_workers: ${String(value)}\n`)
          .parallelWorkers,
      ).toBe(value);
    }
  });

  it.each(['"3"', '0', '-2', '2.5', '3.0', '33', 'three', '[3]', '~', '0x3'])(
    'is empty for %s',
    (value) => {
      expect(
        settingsWith(`build:\n  parallel_workers: ${value}\n`).parallelWorkers,
      ).toBeNull();
    },
  );

  it('is empty when the key is missing', () => {
    expect(settingsWith('build:\n  auto_merge: true\n').parallelWorkers).toBe(
      null,
    );
    expect(settingsWith('').parallelWorkers).toBeNull();
  });
});

describe('repository.merge_method', () => {
  it.each(['squash', 'merge', 'rebase'])('keeps %s', (value) => {
    expect(
      settingsWith(`repository:\n  merge_method: ${value}\n`).mergeMethod,
    ).toBe(value);
  });

  it.each(['Squash', 'fast-forward', '""', '3', 'true', '[squash]'])(
    'is empty for %s',
    (value) => {
      expect(
        settingsWith(`repository:\n  merge_method: ${value}\n`).mergeMethod,
      ).toBeNull();
    },
  );

  it('is empty when the key is missing', () => {
    expect(settingsWith('').mergeMethod).toBeNull();
  });
});
