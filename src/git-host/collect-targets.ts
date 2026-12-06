import { asc } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { project } from '../db/schema.ts';
import { projectNames } from '../projects/names.ts';

export interface Target {
  id: number;
  slug: string;
  name: string;
}

export async function targets(db: Database): Promise<Target[]> {
  const [rows, names] = await Promise.all([
    db
      .select({ id: project.id, slug: project.slug })
      .from(project)
      .orderBy(asc(project.slug)),
    projectNames(db),
  ]);
  const order = new Map(
    names.options().map((option, index) => [option.project, index]),
  );
  const rank = (slug: string): number => order.get(slug) ?? order.size;
  rows.sort((a, b) => rank(a.slug) - rank(b.slug));
  return rows.map(({ id, slug }) => ({ id, slug, name: names.label(slug) }));
}
