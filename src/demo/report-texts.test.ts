import { describe, expect, it } from 'vitest';
import { githubRequest } from '../git-host/github-code.ts';
import { gitlabRequest } from '../git-host/gitlab-code.ts';
import type { RequestRecord } from '../git-host/types.ts';
import { demoGitHub } from './git-host.ts';
import { demoGitLab } from './git-host-gitlab.ts';

const NOW = new Date('2026-11-24T10:00:00.000Z');

function githubRecords(): RequestRecord[] {
  const data = demoGitHub(NOW);
  return data.requests.flatMap(
    (row) => githubRequest(row, data.repository, NOW.toISOString()) ?? [],
  );
}

function gitlabRecords(): RequestRecord[] {
  const data = demoGitLab(NOW);
  return data.requests.flatMap(
    (row) =>
      gitlabRequest(row, [], NOW.toISOString(), {
        notes: data.notes?.[String(row['iid'])] ?? [],
      }) ?? [],
  );
}

describe('the synthetic serenity reports of the demo', () => {
  it.each([
    ['GitHub', githubRecords],
    ['GitLab', gitlabRecords],
  ])(
    'give each %s report a text with points, a gates line and a link',
    (_host, records) => {
      const requests = records().filter((request) => request.reports.length);
      expect(requests.length).toBeGreaterThan(0);
      let refused = 0;
      for (const request of requests) {
        expect(request.reportTexts).toHaveLength(request.reports.length);
        for (const report of request.reports) {
          const text = request.reportTexts.find(
            (each) => each.at === report.at,
          );
          expect(text?.commentUrl).toMatch(
            new RegExp(`^${request.url}#(issuecomment|note)_?-?\\d+$`),
          );
          expect(text?.body).toMatch(
            /^(Points taken off:|No points taken off\.)$/m,
          );
          expect(text?.body).toMatch(/^Gates: /m);
          const refuses =
            report.score < report.threshold || !report.gatesPassed;
          if (refuses) refused += 1;
          expect(text?.body.includes('\n### What you decide\n')).toBe(refuses);
        }
      }
      expect(refused).toBeGreaterThan(0);
    },
  );
});
