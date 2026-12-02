import { appendFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import cliManifest from '../cli/package.json' with { type: 'json' };
import { SEMVER } from '../cli/scripts/release.ts';
import manifest from '../package.json' with { type: 'json' };

const REGISTRY = 'ghcr.io';

export interface ImageInput {
  repository: string;
  version: string;
  tag: string | undefined;
  publish: boolean;
}

export interface ImageTarget {
  manifest: string;
  tagPrefix: string;
  suffix: string;
}

export const INSTANCE_IMAGE: ImageTarget = {
  manifest: 'package.json',
  tagPrefix: 'v',
  suffix: '',
};

export const RUNNER_IMAGE: ImageTarget = {
  manifest: 'cli/package.json',
  tagPrefix: 'cli-v',
  suffix: '-runner',
};

export type ImagePlan =
  { ok: true; tags: string[] } | { ok: false; error: string };

function refusal(
  { repository, version, tag, publish }: ImageInput,
  { manifest: file, tagPrefix }: ImageTarget,
): string | undefined {
  if (!/^[^/]+\/[^/]+$/.test(repository)) {
    return `GITHUB_REPOSITORY must be <owner>/<name>, not "${repository}".`;
  }
  if (!SEMVER.test(version)) {
    return `The version ${version} of ${file} is not a semantic version.`;
  }
  if (version.includes('+')) {
    return `The version ${version} of ${file} holds a +, which a Docker tag cannot.`;
  }
  if (tag !== undefined && tag !== `${tagPrefix}${version}`) {
    return `The tag ${tag} does not match the version ${version} of ${file}: push the tag ${tagPrefix}${version}, or change the version.`;
  }
  if (publish && tag === undefined) {
    return `Publishing needs a ${tagPrefix}<version> tag: push the tag ${tagPrefix}${version}.`;
  }
  return undefined;
}

function movingTags(version: string): string[] {
  if (version.includes('-')) return [];
  const [major, minor] = version.split('.');
  return [`${major}.${minor}`, 'latest'];
}

export function imagePlan(
  input: ImageInput,
  target: ImageTarget = INSTANCE_IMAGE,
): ImagePlan {
  const error = refusal(input, target);
  if (error !== undefined) return { ok: false, error };
  const image = `${REGISTRY}/${input.repository.toLowerCase()}${target.suffix}`;
  const tags = [input.version, ...movingTags(input.version)];
  return { ok: true, tags: tags.map((tag) => `${image}:${tag}`) };
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      tag: { type: 'string' },
      publish: { type: 'boolean', default: false },
      runner: { type: 'boolean', default: false },
    },
  });
  const target = values.runner ? RUNNER_IMAGE : INSTANCE_IMAGE;
  const version = values.runner ? cliManifest.version : manifest.version;
  const plan = imagePlan(
    {
      repository: process.env['GITHUB_REPOSITORY'] ?? '',
      version,
      tag: values.tag === '' ? undefined : values.tag,
      publish: values.publish,
    },
    target,
  );
  if (!plan.ok) {
    process.stderr.write(`::error::${plan.error}\n`);
    return 1;
  }
  const lines = `version=${version}\ntags=${plan.tags.join(',')}\n`;
  process.stdout.write(lines);
  const output = process.env['GITHUB_OUTPUT'];
  if (output !== undefined && output !== '') await appendFile(output, lines);
  return 0;
}

if (import.meta.main) process.exitCode = await main();
