import { appendFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { SEMVER } from '../cli/scripts/release.ts';
import manifest from '../package.json' with { type: 'json' };

const REGISTRY = 'ghcr.io';

export interface ImageInput {
  repository: string;
  version: string;
  tag: string | undefined;
  publish: boolean;
}

export type ImagePlan =
  { ok: true; tags: string[] } | { ok: false; error: string };

function refusal({
  repository,
  version,
  tag,
  publish,
}: ImageInput): string | undefined {
  if (!/^[^/]+\/[^/]+$/.test(repository)) {
    return `GITHUB_REPOSITORY must be <owner>/<name>, not "${repository}".`;
  }
  if (!SEMVER.test(version)) {
    return `The version ${version} of package.json is not a semantic version.`;
  }
  if (version.includes('+')) {
    return `The version ${version} of package.json holds a +, which a Docker tag cannot.`;
  }
  if (tag !== undefined && tag !== `v${version}`) {
    return `The tag ${tag} does not match the version ${version} of package.json: push the tag v${version}, or change the version.`;
  }
  if (publish && tag === undefined) {
    return `Publishing needs a v<version> tag: push the tag v${version}.`;
  }
  return undefined;
}

function movingTags(version: string): string[] {
  if (version.includes('-')) return [];
  const [major, minor] = version.split('.');
  return [`${major}.${minor}`, 'latest'];
}

export function imagePlan(input: ImageInput): ImagePlan {
  const error = refusal(input);
  if (error !== undefined) return { ok: false, error };
  const image = `${REGISTRY}/${input.repository.toLowerCase()}`;
  const tags = [input.version, ...movingTags(input.version)];
  return { ok: true, tags: tags.map((tag) => `${image}:${tag}`) };
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      tag: { type: 'string' },
      publish: { type: 'boolean', default: false },
    },
  });
  const plan = imagePlan({
    repository: process.env['GITHUB_REPOSITORY'] ?? '',
    version: manifest.version,
    tag: values.tag === '' ? undefined : values.tag,
    publish: values.publish,
  });
  if (!plan.ok) {
    process.stderr.write(`::error::${plan.error}\n`);
    return 1;
  }
  const lines = `version=${manifest.version}\ntags=${plan.tags.join(',')}\n`;
  process.stdout.write(lines);
  const output = process.env['GITHUB_OUTPUT'];
  if (output !== undefined && output !== '') await appendFile(output, lines);
  return 0;
}

if (import.meta.main) process.exitCode = await main();
