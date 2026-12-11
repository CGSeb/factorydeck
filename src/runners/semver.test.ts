import { describe, expect, it } from 'vitest';
import { compareSemVer, isSemVer, updateAvailable } from './semver.ts';

describe('updateAvailable', () => {
  it.each([
    ['2.3.9', true],
    ['2.4.0', false],
    ['2.4.0+build.7', false],
    ['2.4.0-rc.1', true],
    ['2.5.0-beta.1', false],
    ['2.10.0', false],
    ['v2.3.0', false],
    ['2.3', false],
    ['dev', false],
    ['unknown', false],
  ])('with latest 2.4.0, says %s has an update: %s', (version, expected) => {
    expect(updateAvailable(version, '2.4.0')).toBe(expected);
  });

  it('says no update while the latest version is unknown', () => {
    expect(updateAvailable('0.0.1', null)).toBe(false);
  });

  it('compares with a latest version that has build metadata', () => {
    expect(updateAvailable('2.4.0', '2.4.0+build.9')).toBe(false);
    expect(updateAvailable('2.3.0', '2.4.0+build.9')).toBe(true);
  });
});

describe('compareSemVer', () => {
  it('orders the precedence example of SemVer 2.0.0', () => {
    const ordered = [
      '1.0.0-alpha',
      '1.0.0-alpha.1',
      '1.0.0-alpha.beta',
      '1.0.0-beta',
      '1.0.0-beta.2',
      '1.0.0-beta.11',
      '1.0.0-rc.1',
      '1.0.0',
    ];
    for (const [index, lower] of ordered.entries()) {
      for (const higher of ordered.slice(index + 1)) {
        expect(compareSemVer(lower, higher), `${lower} < ${higher}`).toBe(-1);
        expect(compareSemVer(higher, lower), `${higher} > ${lower}`).toBe(1);
      }
      expect(compareSemVer(lower, lower)).toBe(0);
    }
  });

  it('compares major, minor and patch as numbers', () => {
    expect(compareSemVer('1.0.0', '2.0.0')).toBe(-1);
    expect(compareSemVer('2.1.0', '2.0.9')).toBe(1);
    expect(compareSemVer('2.1.10', '2.1.9')).toBe(1);
    expect(compareSemVer('9007199254740993.0.0', '9007199254740992.0.0')).toBe(
      1,
    );
  });

  it('ignores build metadata', () => {
    expect(compareSemVer('1.0.0+a', '1.0.0+b')).toBe(0);
    expect(compareSemVer('1.0.0-rc.1+a', '1.0.0-rc.1')).toBe(0);
  });

  it('compares nothing that is not a semantic version', () => {
    expect(compareSemVer('v1.0.0', '1.0.0')).toBeUndefined();
    expect(compareSemVer('1.0.0', '01.0.0')).toBeUndefined();
  });
});

describe('isSemVer', () => {
  it.each(['1.0.0', '0.0.0', '1.2.3-rc.1', '1.2.3+build', '1.2.3-a.b+c.d'])(
    'accepts %s',
    (version) => {
      expect(isSemVer(version)).toBe(true);
    },
  );

  it.each([
    'v1.0.0',
    '1.0',
    '1.0.0.0',
    '01.0.0',
    '1.0.0-01',
    '1.0.0-',
    '1.0.0+',
    ' 1.0.0',
    '',
  ])('rejects %j', (version) => {
    expect(isSemVer(version)).toBe(false);
  });
});
