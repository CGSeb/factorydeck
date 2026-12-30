import { describe, expect, it } from 'vitest';
import { BUG, dispatchTest, minutes } from '../test/dispatch.ts';
import { dispatchProject } from './dispatch.ts';

const t = dispatchTest();

describe('the model and effort of an automatic job', () => {
  it("gives an automatic build and fix the project's model and effort", async () => {
    await t.setProject({ model: 'opus', effort: 'medium' });
    await t.issue(1);
    await t.issue(2, { labels: ['ready', BUG] });
    await dispatchProject(t.db, t.projectId, minutes(100));
    const rows = await t.jobs();
    expect(
      rows.map(({ kind, model, effort }) => ({ kind, model, effort })),
    ).toEqual([
      { kind: 'build', model: 'opus', effort: 'medium' },
      { kind: 'fix', model: 'opus', effort: 'medium' },
    ]);
  });

  it('leaves both empty for a project with neither setting', async () => {
    await t.issue(1);
    await dispatchProject(t.db, t.projectId, minutes(100));
    expect((await t.jobs())[0]).toMatchObject({ model: null, effort: null });
  });
});

describe('the role agents of an automatic job', () => {
  it("gives an automatic build and fix the project's role agents, empty without any", async () => {
    await t.issue(1);
    await dispatchProject(t.db, t.projectId, minutes(100));
    await t.setHost({ roleAgents: ['claude-code', 'codex'] });
    await t.issue(2, { labels: ['ready', BUG] });
    await dispatchProject(t.db, t.projectId, minutes(200));
    const rows = await t.jobs();
    expect(rows.map(({ kind, roleAgents }) => ({ kind, roleAgents }))).toEqual([
      { kind: 'build', roleAgents: [] },
      { kind: 'fix', roleAgents: ['claude-code', 'codex'] },
    ]);
  });
});
