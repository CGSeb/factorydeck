import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { frictionDetail } from '../db/schema.ts';
import { locationOf } from '../frictions/log-files.ts';
import { fullOutput } from '../frictions/log-texts.ts';
import { loadTexts } from '../frictions/occurrences.ts';
import { buildReport } from '../frictions/report.ts';
import { resultHead } from '../frictions/report-occurrences.ts';
import { ingest } from '../ingest/ingest.ts';
import { select } from '../overview/query.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { addProject, minutes } from '../test/cli-batch.ts';
import { type FrictionInput, batch } from '../test/cli-frictions.ts';
import { useIngestApp } from '../test/cli-ingest-app.ts';
import { readError, shellError, stopBlock } from '../test/friction-details.ts';
import {
  EVERY_PROJECT_HAS_FACTORY,
  type Line,
  assistant,
  minute,
  sessionsFolder,
  userText,
  writeLog,
} from '../test/session-logs.ts';

const app = useIngestApp();
const { send } = app;

const QUERY = {
  period: 'all',
  timeZone: 'UTC',
  project: 'shop',
  now: new Date(minutes(60)),
} as const;

function lines(count: number, prefix = 'line'): string {
  return Array.from(
    { length: count },
    (_, index) => `${prefix} ${String(index + 1)}`,
  ).join('\n');
}

function occurrenceBlocks(markdown: string): string[] {
  return markdown
    .split('\n### Occurrences\n')
    .slice(1)
    .map((block) => block.split('\n## ')[0]?.trim() ?? '');
}

function withoutHeadings(block: string): string {
  return block.replaceAll(/^#### .*$/gm, '####');
}

async function report(home = '/nowhere', project: string = QUERY.project) {
  return (
    await buildReport(app.h().db, { ...QUERY, project }, DEFAULT_CONFIG, {
      home,
      reports: [],
    })
  ).markdown;
}

function readAt(
  at: number,
  path: string,
  outputHead: string | null,
  output = 'File does not exist.',
): FrictionInput {
  return {
    ...readError(),
    recordId: `rec-${String(at)}`,
    at: minutes(at),
    details: {
      shell: false,
      input: JSON.stringify({ file_path: path }),
      output,
      outputHead,
    },
  };
}

describe('the friction report with stored details', () => {
  it('writes the stored command, input, output and message of each occurrence', async () => {
    await addProject(app.h().db);
    await send(
      batch([
        shellError('rec-1', `… 398 earlier lines not shown.\n${lines(3)}`),
        stopBlock(lines(25, 'check')),
        readAt(4, 'b.ts', 'No b.ts'),
        readAt(5, 'c.ts', null, `${lines(25, 'missing')}\n`),
        readAt(7, 'a.ts', 'No a.ts'),
        readAt(8, 'a.ts', 'No a.ts'),
        readAt(9, 'a.ts', 'No a.ts'),
      ]),
    );
    const blocks = occurrenceBlocks(await report()).map(withoutHeadings);
    const fence = '```';
    expect(blocks).toEqual([
      [
        '####',
        '',
        `${fence}json\n{"file_path":"a.ts"}\n${fence}`,
        '',
        `${fence}text\nNo a.ts\n${fence}`,
        '',
        '####',
        '',
        `${fence}json\n{"file_path":"c.ts"}\n${fence}`,
        '',
        `${fence}text\n${lines(20, 'missing')}\n${fence}`,
        '',
        '####',
        '',
        `${fence}json\n{"file_path":"b.ts"}\n${fence}`,
        '',
        `${fence}text\nNo b.ts\n${fence}`,
      ].join('\n'),
      ['####', '', `${fence}text\n${lines(20, 'check')}\n${fence}`].join('\n'),
      [
        '####',
        '',
        `${fence}bash\npnpm test\n${fence}`,
        '',
        'Exit code 2',
        '',
        `${fence}text\n… 398 earlier lines not shown.\n${lines(3)}\n${fence}`,
      ].join('\n'),
      ['####', '', "Details stay on the developer's machine."].join('\n'),
    ]);
  });

  it('cuts a stored stop block message head at 2000 characters', async () => {
    await addProject(app.h().db);
    const message = `${'m'.repeat(2000)}…`;
    await send(
      batch([
        {
          ...stopBlock(),
          details: { message: 'm'.repeat(3000), messageHead: message },
        },
      ]),
    );
    expect(await report()).toContain(`\`\`\`text\n${message}\n\`\`\``);
  });
});

describe('the friction report over stored details of local frictions', () => {
  const HOME = '/home/dev';
  const CWD = `${HOME}/work/shop`;

  function toolCall(
    at: number,
    id: string,
    name: string,
    input: Record<string, unknown>,
  ): Line {
    return assistant(
      { uuid: `a-${id}`, at, cwd: CWD },
      {
        requestId: `req-${id}`,
        stopReason: 'tool_use',
        content: [{ type: 'tool_use', id, name, input }],
      },
    );
  }

  function toolFailure(at: number, id: string, content: string): Line {
    return {
      ...userText({ uuid: `r-${id}`, at, cwd: CWD }, ''),
      message: {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: id, is_error: true, content },
        ],
      },
    };
  }

  it('writes the same occurrence blocks from stored details as from the log', async () => {
    const { db } = app.h();
    const folder = await sessionsFolder();
    await writeLog(join(folder, 'project', 'session-r.jsonl'), [
      userText({ uuid: 'u0', at: 0, cwd: CWD }, 'Build it'),
      toolCall(1, 't1', 'Bash', { command: 'pnpm test' }),
      toolFailure(
        2,
        't1',
        `Exit code 1\n${lines(60)}\n\`\`\`\nFAIL ${CWD}/a.test.ts\n\`\`\``,
      ),
      toolCall(3, 't2', 'Bash', { command: 'pnpm lint' }),
      toolFailure(4, 't2', 'Exit code 2\n\u001b[31mlint error\u001b[0m'),
      toolCall(5, 't3', 'Edit', { file_path: 'a.ts', old_string: 'x' }),
      toolFailure(
        6,
        't3',
        `<tool_use_error>${lines(25, 'edit')}</tool_use_error>`,
      ),
      toolCall(7, 't4', 'Write', { file_path: 'b.ts' }),
      toolFailure(
        8,
        't4',
        `<tool_use_error>${'w'.repeat(2500)}</tool_use_error>`,
      ),
      {
        type: 'system',
        subtype: 'stop_hook_summary',
        uuid: 's1',
        timestamp: minute(11),
        hookErrors: [`[make check]: ${'s'.repeat(2500)}\n${lines(25)}`],
      },
    ]);
    await ingest(db, folder, { ...EVERY_PROJECT_HAS_FACTORY, home: HOME });
    const [session] = await select(db, sql`select project from session`);
    const project = String(session?.['project']);
    const local = await report(HOME, project);

    const sources = await select(
      db,
      sql`select id, kind, agent, source_path, record_uuid, position
        from friction where kind in ('tool-error', 'stop-blocked')`,
    );
    const located = sources.map((source) =>
      locationOf(source, String(source['id'])),
    );
    const { found } = await loadTexts(db, located, HOME);
    expect(found.size).toBe(5);
    for (const source of sources) {
      const texts = found.get(String(source['id'])) ?? null;
      if (texts === null) throw new Error('No texts in the log');
      await db.insert(frictionDetail).values(
        texts.kind === 'stop-blocked'
          ? {
              frictionId: Number(source['id']),
              shell: null,
              input: null,
              output: fullOutput(texts.message),
              outputHead: resultHead(texts.message),
            }
          : {
              frictionId: Number(source['id']),
              shell: false,
              input: texts.input,
              output: fullOutput(texts.output),
              outputHead: resultHead(texts.output),
            },
      );
    }
    const stored = await report('/nowhere', project);

    expect(occurrenceBlocks(local)).toHaveLength(4);
    expect(local).not.toContain('no longer on this computer');
    expect(stored).toBe(local);
    expect(await report(HOME, project)).toBe(local);
  });
});
