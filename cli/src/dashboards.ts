import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { CredentialsError, writeAtomically } from './credentials.ts';
import { type HomeSource, homeFile } from './home.ts';
import { serverOrigin } from './origin.ts';

const settingsSchema = z.object({
  version: z.literal(1),
  projects: z.record(
    z.string().min(1),
    z.string().refine((value) => serverOrigin(value) === value),
  ),
});

export type DashboardSettings = Record<string, string>;

export function dashboardsPath(source: HomeSource): string {
  return homeFile(source, 'dashboards.json');
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export async function readDashboards(file: string): Promise<DashboardSettings> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (isMissing(error)) return {};
    throw new CredentialsError(file, 'read');
  }
  if (text.trim() === '') return {};
  const parsed = settingsSchema.safeParse(parseJson(text));
  if (!parsed.success) throw new CredentialsError(file, 'read');
  return parsed.data.projects;
}

export async function updateDashboards(
  file: string,
  change: (projects: DashboardSettings) => DashboardSettings,
): Promise<void> {
  const projects = change(await readDashboards(file));
  await writeAtomically(
    file,
    `${JSON.stringify({ version: 1, projects }, null, 2)}\n`,
  );
}
