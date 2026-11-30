import { describe, expect, it } from 'vitest';
import { imagePlan } from './release-image.ts';

const repository = 'Example-Org/FactoryDeck';
const name = 'ghcr.io/example-org/factorydeck';

function plan(version: string, tag: string | undefined, publish = true) {
  return imagePlan({ repository, version, tag, publish });
}

describe('imagePlan', () => {
  it('tags a stable version with itself, its minor and latest, in lower case', () => {
    expect(plan('2.3.4', 'v2.3.4')).toEqual({
      ok: true,
      tags: [`${name}:2.3.4`, `${name}:2.3`, `${name}:latest`],
    });
  });

  it('tags a version holding a hyphen with itself only', () => {
    expect(plan('2.0.0-rc.1', 'v2.0.0-rc.1')).toEqual({
      ok: true,
      tags: [`${name}:2.0.0-rc.1`],
    });
  });

  it.each(['v2.3.5', '2.3.4', 'cli-v2.3.4', 'v2.3'])(
    'refuses the tag %s for the version 2.3.4',
    (tag) => {
      expect(plan('2.3.4', tag)).toEqual({
        ok: false,
        error: `The tag ${tag} does not match the version 2.3.4 of package.json: push the tag v2.3.4, or change the version.`,
      });
    },
  );

  it.each(['2.3.4+build.1', '2.3.4-rc.1+build.1'])(
    'refuses the version %s, which holds a plus',
    (version) => {
      expect(plan(version, `v${version}`)).toEqual({
        ok: false,
        error: `The version ${version} of package.json holds a +, which a Docker tag cannot.`,
      });
    },
  );

  it.each(['', '2.3', 'v2.3.4', '02.3.4'])(
    'refuses the version "%s", which is not a semantic version',
    (version) => {
      expect(plan(version, undefined, false)).toEqual({
        ok: false,
        error: `The version ${version} of package.json is not a semantic version.`,
      });
    },
  );

  it('plans a build without a tag when nothing is published', () => {
    expect(plan('2.3.4', undefined, false)).toMatchObject({ ok: true });
  });

  it('refuses to publish without a tag', () => {
    expect(plan('2.3.4', undefined)).toEqual({
      ok: false,
      error: 'Publishing needs a v<version> tag: push the tag v2.3.4.',
    });
  });

  it.each(['', 'factorydeck', 'org/'])(
    'refuses the repository "%s"',
    (value) => {
      expect(
        imagePlan({
          repository: value,
          version: '2.3.4',
          tag: undefined,
          publish: false,
        }),
      ).toEqual({
        ok: false,
        error: `GITHUB_REPOSITORY must be <owner>/<name>, not "${value}".`,
      });
    },
  );
});
