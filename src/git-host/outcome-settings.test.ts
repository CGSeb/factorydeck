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

describe('the tracker section', () => {
  it('keeps each value trimmed, the kind lower-cased', () => {
    expect(
      settingsWith(
        [
          'tracker:',
          '  kind: " Linear "',
          '  team: " ENG "',
          '  project: Web app',
          '  label: factory',
          '  done: Done',
          '',
        ].join('\n'),
      ).tracker,
    ).toEqual({
      kind: 'linear',
      team: 'ENG',
      project: 'Web app',
      label: 'factory',
      done: 'Done',
    });
  });

  it('keeps up to 200 characters, and a kind of up to 40', () => {
    const long = 'x'.repeat(200);
    expect(
      settingsWith(`tracker:\n  kind: ${'k'.repeat(40)}\n  team: ${long}\n`)
        .tracker,
    ).toMatchObject({ kind: 'k'.repeat(40), team: long });
    expect(
      settingsWith(
        `tracker:\n  kind: ${'k'.repeat(41)}\n  team: ${long}y\n  done: ${'é'.repeat(200)}\n`,
      ).tracker,
    ).toMatchObject({ kind: null, team: null, done: 'é'.repeat(200) });
  });

  it.each(['""', '"  "', '3', 'true', '[ENG]', '{ key: ENG }', '~'])(
    'is empty for %s',
    (value) => {
      expect(
        settingsWith(
          ['kind', 'team', 'project', 'label', 'done']
            .map((key) => `  ${key}: ${value}`)
            .join('\n')
            .replace(/^/, 'tracker:\n')
            .concat('\n'),
        ).tracker,
      ).toEqual({
        kind: null,
        team: null,
        project: null,
        label: null,
        done: null,
      });
    },
  );

  it.each(['', 'tracker:\n', 'tracker: linear\n', 'tracker: [linear]\n'])(
    'is empty without a tracker section: %j',
    (text) => {
      expect(settingsWith(text).tracker).toEqual({
        kind: null,
        team: null,
        project: null,
        label: null,
        done: null,
      });
    },
  );
});
