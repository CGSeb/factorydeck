import { mkdtemp, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULES,
  type WorkflowRules,
  loadWorkflowConfig,
  parseWorkflowConfig,
  rulesFor,
} from './config.ts';

const PATH = '/configs/factorydeck.yml';

function errorOf(text: string): string {
  try {
    parseWorkflowConfig(text, PATH);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error('Expected an invalid configuration');
}

function errorLines(text: string): string[] {
  const [first, ...lines] = errorOf(text).split('\n');
  expect(first).toBe(`Invalid configuration in ${PATH}:`);
  return lines;
}

function rulesOf(text: string, project = '/p'): WorkflowRules {
  return rulesFor(parseWorkflowConfig(text, PATH), project);
}

describe('loadWorkflowConfig', () => {
  it('applies the defaults when the file is missing', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'factorydeck-config-'));
    const path = join(folder, 'factorydeck.yml');
    const config = loadWorkflowConfig(path);
    expect(config.path).toBe(path);
    expect(config.exists).toBe(false);
    expect(config.rules).toEqual(DEFAULT_RULES);
    expect(config.projects.size).toBe(0);
  });

  it('reads a valid file', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'factorydeck-config-'));
    const path = join(folder, 'factorydeck.yml');
    await writeFile(
      path,
      [
        'version: 1',
        'roles:',
        '  - name: builder',
        "    description: '^Build #\\d+'",
        "    agent_type: 'general-purpose'",
        '  - name: reviewer',
        "    description: '^Review '",
        'work_items:',
        '  - from: branch',
        "    pattern: '^[a-z]+/(\\d+)-'",
      ].join('\n'),
    );
    const config = loadWorkflowConfig(path);
    expect(config.exists).toBe(true);
    expect(config.rules).toEqual(DEFAULT_RULES);
  });

  it('reports a file it cannot read', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'factorydeck-config-'));
    expect(() => loadWorkflowConfig(folder)).toThrow(
      `Invalid configuration in ${folder}:`,
    );
  });
});

describe('parseWorkflowConfig', () => {
  it('ignores the work_items keys, global and per project, even invalid ones', () => {
    const text = [
      'version: 1',
      'work_items:',
      '  - from: body',
      '    pattern: "("',
      '    label: x',
      'projects:',
      '  /work/app/:',
      '    work_items: []',
      '  ~/code/lib:',
      '    work_items:',
      '      - from: title',
      "        pattern: 'issue (\\d+)'",
    ].join('\n');
    expect(rulesOf(text).workItems).toEqual(DEFAULT_RULES.workItems);
    expect(rulesOf(text, '/work/app').workItems).toEqual(
      DEFAULT_RULES.workItems,
    );
    expect(rulesOf(text, join(homedir(), 'code', 'lib')).workItems).toEqual(
      DEFAULT_RULES.workItems,
    );
    expect(rulesOf('version: 1\nwork_items: []\n').workItems).toEqual(
      DEFAULT_RULES.workItems,
    );
  });

  it('ignores the roles keys, global and per project, even invalid ones', () => {
    const text = [
      'version: 1',
      'roles:',
      '  - name: main',
      "    description: '('",
      '    label: x',
      'projects:',
      '  /work/app:',
      '    roles:',
      '      - name: coder',
      '        description: Build',
    ].join('\n');
    expect(rulesOf(text).roles).toEqual(DEFAULT_RULES.roles);
    expect(rulesOf(text, '/work/app').roles).toEqual(DEFAULT_RULES.roles);
    expect(rulesOf('version: 1\nroles:\n').roles).toEqual(DEFAULT_RULES.roles);
  });

  it('reports YAML that does not parse', () => {
    const lines = errorLines('version: 1\nwork_items: [\n');
    expect(lines.length).toBeGreaterThan(0);
    expect(lines[0]).toMatch(/^ {2}\(yaml\) .*line \d+, column \d+/);
  });

  it('reports a missing or wrong version', () => {
    expect(errorLines('work_items: []\n')).toEqual([
      expect.stringMatching(/^ {2}version: /),
    ]);
    expect(errorLines('version: 2\n')).toEqual([
      expect.stringMatching(/^ {2}version: /),
    ]);
  });

  it('reports unknown keys with their key path', () => {
    expect(
      errorLines(
        [
          'version: 1',
          'colour: blue',
          'projects:',
          '  /work/app:',
          '    label: x',
        ].join('\n'),
      ),
    ).toEqual(
      expect.arrayContaining([
        '  colour: unknown key',
        '  projects["/work/app"].label: unknown key',
      ]),
    );
  });

  it('reports a project key that is neither absolute nor under ~', () => {
    expect(
      errorLines('version: 1\nprojects:\n  code/app:\n    work_items: []\n'),
    ).toEqual([
      expect.stringMatching(
        /^ {2}projects\["code\/app"\]: .*absolute path or start with ~/,
      ),
    ]);
  });

  it('reports a ~ key that is neither ~ nor under ~/', () => {
    expect(
      errorLines(
        [
          'version: 1',
          'projects:',
          '  ~bob/x:',
          '    work_items: []',
          '  ~factorydeck:',
          '    work_items: []',
          '  ~/ok:',
          '    work_items: []',
          "  '~':",
          '    work_items: []',
        ].join('\n'),
      ),
    ).toEqual([
      '  projects["~bob/x"]: a path starting with ~ must be ~ or start with ~/',
      '  projects["~factorydeck"]: a path starting with ~ must be ~ or start with ~/',
    ]);
  });

  it('reports two keys naming the same project, with both keys', () => {
    expect(
      errorLines(
        [
          'version: 1',
          'projects:',
          '  /a:',
          '    work_items: []',
          '  /a/:',
          '    work_items: []',
          `  ${homedir()}/code:`,
          '    work_items: []',
          '  ~/code//:',
          '    work_items: []',
        ].join('\n'),
      ),
    ).toEqual([
      '  projects["/a/"]: same project as "/a"',
      `  projects["~/code//"]: same project as ${JSON.stringify(`${homedir()}/code`)}`,
    ]);
  });
});
