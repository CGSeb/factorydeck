import { describe, expect, it } from 'vitest';
import { ghRequest } from '../test/git-host.ts';
import type { RunCli } from './command.ts';
import { githubCodeReader, githubRequest } from './github-code.ts';
import { gitlabCodeReader, gitlabRequest } from './gitlab-code.ts';
import { MAX_TICKET_CLOSES, ticketCloses } from './ticket-closes.ts';

const NOW = '2026-03-05T10:00:00.000Z';
const REPOSITORY = 'example-org/example-app';

function branch(name: string): string[] {
  return ticketCloses('ENG', name, '');
}

function body(text: string): string[] {
  return ticketCloses('ENG', 'main', text);
}

describe('the ticket keys of a head branch', () => {
  it.each([
    ['feat/ENG-123-export', ['ENG-123']],
    ['alice/eng-123-export', ['ENG-123']],
    ['eng-123', ['ENG-123']],
    ['fix/ENG-7', ['ENG-7']],
    ['feat/ENG-1-ENG-2', ['ENG-1', 'ENG-2']],
    ['feat_ENG-5_export', ['ENG-5']],
    ['feat/ENG_5_export', []],
    ['feat/ENG-1234x', []],
    ['feat/xENG-12', []],
    ['feat/eng-0123-x', []],
    ['fix/ENG-0', []],
    ['feat/ENG-1234567890', []],
    ['feat/ENG-123456789', ['ENG-123456789']],
    ['feat/OPS-12-export', []],
    ['feat/12-export', []],
    ['', []],
  ])('reads %j as %j', (name, keys) => {
    expect(branch(name)).toEqual(keys);
  });
});

describe('the ticket keys of a body', () => {
  it.each([
    ['Closes ENG-123', ['ENG-123']],
    ['fixes: ENG-9', ['ENG-9']],
    ['RESOLVED ENG-4', ['ENG-4']],
    [
      'close ENG-1\nclosed ENG-2\nfix ENG-3\nfixed ENG-4',
      ['ENG-1', 'ENG-2', 'ENG-3', 'ENG-4'],
    ],
    ['resolve ENG-5\tresolves\tENG-6', ['ENG-5', 'ENG-6']],
    ['Closes ENG-1, closes ENG-2', ['ENG-1', 'ENG-2']],
    ['Closes ENG-1, ENG-2', ['ENG-1']],
    ['Closes eng-1', []],
    ['Closes Eng-1', []],
    ['Closes ENG-1x', []],
    ['Closes ENG-1_a', []],
    ['Closes ENG-0', []],
    ['Unclosed ENG-1, prefix/fixes ENG-2, pre-fixes ENG-3, 2fixes ENG-4', []],
    ['This fixes\nENG-12', []],
    ['Refs ENG-12, Part of ENG-13', []],
    ['Closes OPS-12', []],
    ['Closes #12', []],
  ])('reads %j as %j', (text, keys) => {
    expect(body(text)).toEqual(keys);
  });
});

describe('the ticket keys of a Jira project key', () => {
  it.each([
    ['ABC', 'feat/ABC-123-export', '', ['ABC-123']],
    ['ABC', 'alice/abc-123-export', '', ['ABC-123']],
    ['ABC', 'abc-123', '', ['ABC-123']],
    ['ABC', 'fix/ABC-7', '', ['ABC-7']],
    ['ABC', 'feat/ABC-1-ABC-2', '', ['ABC-1', 'ABC-2']],
    ['ABC', 'feat/ABC-1234x', '', []],
    ['ABC', 'feat/xABC-12', '', []],
    ['ABC', 'feat/abc-0123-x', '', []],
    ['ABC', 'fix/ABC-0', '', []],
    ['ABC', 'feat/ABC-1234567890', '', []],
    ['ABC', 'feat/OPS-3', '', []],
    ['AB2', 'feat/ab2-5', '', ['AB2-5']],
    ['AB2', 'main', 'Closes AB2-5', ['AB2-5']],
    ['AB', 'feat/ABC-12', 'Closes ABC-12', []],
    ['ABC', 'feat/AB-12', 'Closes AB-12', []],
    ['ABC', 'main', 'Closes ABC-123', ['ABC-123']],
    ['ABC', 'main', 'fixes: ABC-9', ['ABC-9']],
    ['ABC', 'main', 'RESOLVED ABC-4', ['ABC-4']],
    ['ABC', 'main', 'Closes ABC-1, closes ABC-2', ['ABC-1', 'ABC-2']],
    ['ABC', 'main', 'Closes ABC-1, ABC-2', ['ABC-1']],
    ['ABC', 'main', 'Closes OPS-3', []],
    ['ABC', 'main', 'Closes https://acme.atlassian.net/browse/ABC-12', []],
    ['ABC', 'main', 'Closes [ABC-12](https://acme.atlassian.net)', []],
    ['ABC', 'feat/ABC-3', 'Closes ABC-1\nFixes ABC-3', ['ABC-3', 'ABC-1']],
  ])('with the key %j, reads %j and %j as %j', (key, name, text, keys) => {
    expect(ticketCloses(key, name, text)).toEqual(keys);
  });

  it('keeps at most 50 keys', () => {
    const lines = Array.from(
      { length: 60 },
      (_, index) => `Closes ABC-${String(index + 1)}`,
    ).join('\n');
    const keys = ticketCloses('ABC', 'feat/ABC-100', lines);
    expect(keys).toHaveLength(MAX_TICKET_CLOSES);
    expect(keys[0]).toBe('ABC-100');
  });
});

describe('the closes list of a ticket project', () => {
  it('puts the branch keys first, keeps each key once and reads only the team', () => {
    expect(
      ticketCloses(
        'ENG',
        'feat/ENG-3-ENG-1',
        'Closes ENG-2\nFixes ENG-3\nCloses OPS-4',
      ),
    ).toEqual(['ENG-3', 'ENG-1', 'ENG-2']);
  });

  it('counts the branch without a body line and a body line without a branch key', () => {
    expect(ticketCloses('ENG', 'feat/eng-12-export', null)).toEqual(['ENG-12']);
    expect(ticketCloses('ENG', 'feat/export', 'Closes ENG-12')).toEqual([
      'ENG-12',
    ]);
  });

  it('keeps at most 50 keys', () => {
    const lines = Array.from(
      { length: 60 },
      (_, index) => `Closes ENG-${String(index + 1)}`,
    ).join('\n');
    const keys = ticketCloses('ENG', 'feat/ENG-100', lines);
    expect(keys).toHaveLength(MAX_TICKET_CLOSES);
    expect(keys[0]).toBe('ENG-100');
    expect(keys.at(-1)).toBe('ENG-49');
  });

  it('matches the team key in any letter case and names nothing for an unusable team', () => {
    expect(ticketCloses('eng', 'feat/ENG-1', 'Closes ENG-2')).toEqual([
      'ENG-1',
      'ENG-2',
    ]);
    expect(ticketCloses('', 'feat/ENG-1', 'Closes ENG-2')).toEqual([]);
    expect(ticketCloses('E.G', 'feat/E.G-1', 'Closes ENG-2')).toEqual([]);
  });
});

describe('a code reader on a ticket project', () => {
  it('ignores the closing references GitHub reports and its #<n> lines', () => {
    const row = ghRequest(4, [12], [], {
      headRefName: 'feat/ENG-12-export',
      body: 'Closes #13\nCloses ENG-14',
    });
    expect(githubRequest(row, REPOSITORY, NOW, 'ENG')?.closes).toEqual([
      'ENG-12',
      'ENG-14',
    ]);
    expect(githubRequest(row, REPOSITORY, NOW)?.closes).toEqual(['12']);
  });

  it('keeps the GitHub closes of a project on the git host, with the #<n> fallback', () => {
    const row = ghRequest(4, [], [], {
      headRefName: 'feat/ENG-12-export',
      body: 'Closes #13\nCloses ENG-14',
    });
    expect(githubRequest(row, REPOSITORY, NOW)?.closes).toEqual(['13']);
  });

  it('reads the GitHub team keys of every pull request it lists or views', async () => {
    const row = ghRequest(4, [12], [], { headRefName: 'fix/eng-7' });
    const run: RunCli = async (args) => (args[1] === 'view' ? row : [row]);
    const reader = githubCodeReader(run, REPOSITORY, () => NOW, 'ENG');
    expect((await reader.requests(null)).map(({ closes }) => closes)).toEqual([
      ['ENG-7'],
    ]);
    expect(
      (await reader.pendingRequests([4])).map(({ closes }) => closes),
    ).toEqual([['ENG-7']]);
  });

  it('ignores the GitLab closes_issues and #<n> lines, and keeps them on the git host', () => {
    const row = {
      iid: 4,
      project_id: 7,
      source_branch: 'feat/ENG-12-export',
      description: 'Closes #13\nResolves ENG-14',
      created_at: NOW,
      updated_at: NOW,
    };
    const closes = [{ iid: 12, project_id: 7 }];
    expect(gitlabRequest(row, closes, NOW, { team: 'ENG' })?.closes).toEqual([
      'ENG-12',
      'ENG-14',
    ]);
    expect(gitlabRequest(row, closes, NOW)?.closes).toEqual(['12']);
    expect(gitlabRequest(row, [], NOW)?.closes).toEqual(['13']);
  });

  it('does not ask GitLab for closes_issues on a ticket project', async () => {
    const seen: string[] = [];
    const run: RunCli = async (args) => {
      const path = args[1] ?? '';
      seen.push(path);
      if (/\/merge_requests\?/.test(path)) return [{ iid: 4 }];
      if (/\/merge_requests\/\d+$/.test(path)) {
        return {
          iid: 4,
          source_branch: 'alice/eng-5-export',
          created_at: NOW,
          updated_at: NOW,
        };
      }
      return [];
    };
    const reader = gitlabCodeReader(
      run,
      'example-group/example-api',
      () => NOW,
      'ENG',
    );
    expect((await reader.requests(null)).map(({ closes }) => closes)).toEqual([
      ['ENG-5'],
    ]);
    expect(
      (await reader.pendingRequests([4])).map(({ closes }) => closes),
    ).toEqual([['ENG-5']]);
    expect(seen.some((path) => path.includes('closes_issues'))).toBe(false);
    expect(seen.some((path) => path.includes('/notes'))).toBe(true);
  });
});

describe('the closing keywords of a body, on edge inputs', () => {
  const LONG = 10_000;

  it.each([
    ['Fixes ENG-12', ['ENG-12']],
    ['closes:\tENG-3.', ['ENG-3']],
    ['resolved  ENG-4', ['ENG-4']],
    ['fix ENG-12a', []],
    ['fix ENG-12_', []],
    ['a/fixes ENG-4', []],
    ['fixes ENG-', []],
    [`fixes ENG-${'1'.repeat(LONG)}x`, []],
    [`fixes${' \t'.repeat(LONG)}_`, []],
    [`fixes ENG${'-'.repeat(LONG)}1`, []],
    [`${'fix '.repeat(LONG)}x`, []],
  ])('reads %j as %j', (text, keys) => {
    expect(body(text)).toEqual(keys);
  });
});
