import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { hashPassword } from '../auth/secrets.ts';
import { createDatabase } from '../db/client.ts';
import { account, apiCall, project, session, subAgent } from '../db/schema.ts';
import { roleRuleStore } from '../roles/project-rules.ts';
import { createScratchDatabase } from '../test/postgres.ts';
import { freePort, start, waitFor } from '../test/server-process.ts';
import { sessionsFolder } from '../test/session-logs.ts';

describe('pnpm start', () => {
  it('ignores factorydeck.yml and FACTORYDECK_CONFIG, and follows the role rules of the database', async () => {
    const scratch = await createScratchDatabase();
    const folder = await sessionsFolder();
    const file = [
      'version: 1',
      'colour: blue',
      'roles:',
      '  - name: filed',
      "    description: '^Build '",
      '',
    ].join('\n');
    await writeFile(join(folder, 'factorydeck.yml'), file);
    const at = new Date('2026-03-12T10:00:00Z');
    const { db, close } = createDatabase(scratch.url);
    try {
      await db.insert(account).values({
        email: 'ada@example.test',
        name: 'Ada',
        passwordHash: await hashPassword('a long passphrase'),
        role: 'manager',
        createdAt: at,
      });
      await db
        .insert(session)
        .values({ id: 'app-1', project: '/work/app', firstAt: at, lastAt: at });
      await db.insert(subAgent).values({
        sessionId: 'app-1',
        id: 'build',
        agentType: 'general-purpose',
        description: 'Build #12',
        firstAt: at,
      });
      await db.insert(apiCall).values({
        sourcePath: '/logs/app-1.jsonl',
        requestKey: 'req_1',
        sessionId: 'app-1',
        subAgentId: 'build',
        at,
        model: 'claude-sonnet-9',
        inputTokens: 10,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 0,
      });
      const [row] = await db
        .select({ id: project.id })
        .from(project)
        .where(eq(project.slug, '/work/app'));
      await roleRuleStore(db).replace(row?.id ?? 0, [
        { name: 'stored', description: '^Build ', agentType: null },
      ]);
    } finally {
      await close();
    }
    const port = await freePort();
    const run = start(
      {
        DATABASE_URL: scratch.url,
        FACTORYDECK_PORT: String(port),
        CLAUDE_PROJECTS_DIR: join(folder, 'none'),
        CODEX_SESSIONS_DIR: join(folder, 'codex'),
        FACTORYDECK_CONFIG: join(folder, 'factorydeck.yml'),
      },
      folder,
    );
    try {
      await waitFor(() => run.output().includes('Database schema up to date'));
      expect(run.output()).not.toContain('configuration');
      const signIn = await fetch(`http://127.0.0.1:${port}/api/auth/sign-in`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'ada@example.test',
          password: 'a long passphrase',
        }),
      });
      const cookie =
        (signIn.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
      const response = await fetch(
        `http://127.0.0.1:${port}/api/roles?period=all&tz=UTC`,
        { headers: { cookie } },
      );
      const body = (await response.json()) as {
        list: { roles: { role: string }[] };
      };
      expect(body.list.roles.map((role) => role.role).sort()).toEqual([
        'main',
        'stored',
      ]);
    } finally {
      run.child.kill();
      await run.exited;
      await scratch.drop();
    }
  }, 20_000);
});
