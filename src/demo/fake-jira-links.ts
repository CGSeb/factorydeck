import { z } from 'zod';

export const FakeJiraLinkSchema = z.object({
  type: z.string().default('Blocks'),
  inward: z.string().optional(),
  outward: z.string().optional(),
});

export type FakeJiraLink = z.output<typeof FakeJiraLinkSchema>;

export const FakeJiraVersionSchema = z.object({
  id: z.string(),
  name: z.string(),
  released: z.boolean().default(false),
  archived: z.boolean().default(false),
  releaseDate: z.string().nullable().default(null),
});

export type FakeJiraVersion = z.output<typeof FakeJiraVersionSchema>;

export function versionJson(
  version: FakeJiraVersion,
  projectId: string,
): Record<string, unknown> {
  return {
    id: version.id,
    name: version.name,
    archived: version.archived,
    released: version.released,
    ...(version.releaseDate === null
      ? {}
      : { releaseDate: version.releaseDate }),
    projectId,
  };
}

export function fixVersionsJson(
  ids: readonly string[],
  project: { id: string; versions: readonly FakeJiraVersion[] } | undefined,
): unknown[] {
  if (project === undefined) return [];
  return ids.flatMap((id) => {
    const version = project.versions.find((known) => known.id === id);
    return version === undefined ? [] : [versionJson(version, project.id)];
  });
}

export function linksJson(
  ticketId: string,
  links: readonly FakeJiraLink[],
): unknown[] {
  return links.map((link, index) => ({
    id: `${ticketId}-${String(index)}`,
    type: {
      name: link.type,
      inward: link.type === 'Blocks' ? 'is blocked by' : link.type,
      outward: link.type === 'Blocks' ? 'blocks' : link.type,
    },
    ...(link.inward === undefined ? {} : { inwardIssue: { key: link.inward } }),
    ...(link.outward === undefined
      ? {}
      : { outwardIssue: { key: link.outward } }),
  }));
}
