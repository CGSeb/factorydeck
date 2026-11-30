import { describe, expect, it } from 'vitest';
import { buildReport } from '../frictions/report.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { addProject, minutes } from '../test/cli-batch.ts';
import { type FrictionInput, batch } from '../test/cli-frictions.ts';
import { useIngestApp } from '../test/cli-ingest-app.ts';
import { readError, shellError, stopBlock } from '../test/friction-details.ts';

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

async function report() {
  return (await buildReport(app.h().db, QUERY, DEFAULT_CONFIG, { reports: [] }))
    .markdown;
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
      ['####', '', 'No details were sent for this friction.'].join('\n'),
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
