import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { project, runnerProject, runnerTokenProject } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { runnerTokenTest, TOKENS } from '../test/runner-tokens.ts';
import { projectRoutes } from '../test/runner-projects.ts';

const t = runnerTokenTest();
const { put, create, claimedIssue } = projectRoutes(t);
const COUNT = 70000;
const BATCH = 5000;

async function addProjects(): Promise<number[]> {
  const ids: number[] = [];
  for (let start = 0; start < COUNT; start += BATCH) {
    const rows = Array.from({ length: BATCH }, (_, index) => {
      const slug = `many-${String(start + index)}`;
      return {
        name: slug,
        slug,
        remote: `${slug}.test/${slug}`,
        createdAt: START,
      };
    });
    const added = await t.h.db
      .insert(project)
      .values(rows)
      .returning({ id: project.id });
    ids.push(...added.map((row) => row.id));
  }
  return ids;
}

describe('a list of more projects than a query has parameters', () => {
  it('is stored by the creation and both PUT routes', async () => {
    const ids = await addProjects();
    const created = await create({ name: 'Fleet', projects: ids });
    expect(created.status).toBe(201);
    const tokenId = (created.body as { id: number }).id;
    const token = (created.body as { token: string }).token;
    expect(
      await t.h.db
        .select({ id: runnerTokenProject.projectId })
        .from(runnerTokenProject)
        .where(eq(runnerTokenProject.tokenId, tokenId)),
    ).toHaveLength(COUNT);

    await put(`${TOKENS}/${String(tokenId)}/projects`, { projects: 'all' });
    const replaced = await put(`${TOKENS}/${String(tokenId)}/projects`, {
      projects: ids,
    });
    expect(replaced.status).toBe(204);
    expect(
      await t.h.db
        .select({ id: runnerTokenProject.projectId })
        .from(runnerTokenProject)
        .where(eq(runnerTokenProject.tokenId, tokenId)),
    ).toHaveLength(COUNT);

    const { runnerId, instance } = await t.tokenRunner(token, 'box');
    const own = await put(`/api/runners/${String(runnerId)}/projects`, {
      projects: ids,
    });
    expect(own.status).toBe(204);
    expect(
      await t.h.db
        .select({ id: runnerProject.projectId })
        .from(runnerProject)
        .where(eq(runnerProject.runnerId, runnerId)),
    ).toHaveLength(COUNT);

    await t.addJob({ issueNumber: 1, projectId: ids.at(-1) ?? 0 });
    expect(await claimedIssue(token, 'box', instance)).toBe(1);

    const unknown = await put(`/api/runners/${String(runnerId)}/projects`, {
      projects: [...ids, 987654321],
    });
    expect(unknown).toEqual({
      status: 400,
      body: { error: 'Unknown project 987654321', field: 'projects' },
    });
  }, 120_000);
});
