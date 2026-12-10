import { describe, expect, it } from 'vitest';
import { requestReports } from './report.ts';
import {
  REPORT_TEXT_LIMIT,
  noteUrl,
  reportText,
  webUrl,
} from './report-text.ts';

const AT = '2026-03-02T10:00:00.000Z';
const LATER = '2026-03-02T11:00:00.000Z';
const TOKEN = `ghp_${'a1B2'.repeat(9)}`;
const URL_20 = 'https://github.com/example-org/example-app/pull/20';

function serenity(score: number, gates = 'Gates: all passed.'): string {
  return `## Serenity: ${String(score)}/100 (threshold 80)\n\n- −10: a note\n\n${gates}`;
}

describe('reportText', () => {
  it('keeps the whole comment, with its secrets masked', () => {
    const body = `${serenity(85)}\n\nThe token ${TOKEN} leaked in a log.`;
    const text = reportText(body);
    expect(text).toContain('## Serenity: 85/100 (threshold 80)');
    expect(text).toContain('Gates: all passed.');
    expect(text).not.toContain(TOKEN);
  });

  it('removes U+0000 and replaces unpaired surrogates, keeping pairs', () => {
    expect(reportText('a\0b \uD800 c \uDC00 d 😀')).toBe('ab � c � d 😀');
  });

  it('keeps 65,536 code points and cuts a longer text at 65,535 with an ellipsis', () => {
    const full = '😀'.repeat(REPORT_TEXT_LIMIT);
    expect(reportText(full)).toBe(full);
    const cut = Array.from(reportText(`${full}x`));
    expect(cut).toHaveLength(REPORT_TEXT_LIMIT);
    expect(cut.at(-2)).toBe('😀');
    expect(cut.at(-1)).toBe('…');
  });
});

describe('webUrl', () => {
  it('keeps an absolute http or https URL only', () => {
    expect(webUrl(`${URL_20}#issuecomment-7`)).toBe(`${URL_20}#issuecomment-7`);
    expect(webUrl('http://git.example/app/pull/1#c1')).toBe(
      'http://git.example/app/pull/1#c1',
    );
    for (const value of [
      '',
      '/example-org/example-app/pull/20#issuecomment-7',
      'javascript:alert(1)',
      'ftp://git.example/file',
      'not a url',
    ]) {
      expect(webUrl(value)).toBeNull();
    }
  });
});

describe('noteUrl', () => {
  const MR = 'https://gitlab.com/example-group/example-api/-/merge_requests/3';

  it('follows the merge request URL with #note_<id>', () => {
    expect(noteUrl(MR, 41)).toBe(`${MR}#note_41`);
    expect(noteUrl(`${MR}#old`, 41)).toBe(`${MR}#note_41`);
  });

  it('gives null without an id or an absolute http or https URL', () => {
    expect(noteUrl(MR, undefined)).toBeNull();
    expect(noteUrl('', 41)).toBeNull();
    expect(noteUrl('/-/merge_requests/3', 41)).toBeNull();
    expect(noteUrl('file:///tmp/3', 41)).toBeNull();
  });
});

describe('requestReports', () => {
  it('keeps the text and URL of report comments only, sorted by time', () => {
    const found = requestReports([
      { body: 'Thanks, merging.', createdAt: AT, commentUrl: `${URL_20}#c1` },
      { body: serenity(90), createdAt: LATER, commentUrl: `${URL_20}#c3` },
      { body: serenity(70), createdAt: AT, commentUrl: null },
      { body: serenity(99), createdAt: null, commentUrl: `${URL_20}#c4` },
    ]);
    expect(found.reports.map((report) => report.score)).toEqual([70, 90]);
    expect(found.report?.score).toBe(90);
    expect(found.reportTexts).toEqual([
      { at: AT, body: serenity(70), commentUrl: null },
      { at: LATER, body: serenity(90), commentUrl: `${URL_20}#c3` },
    ]);
  });

  it('keeps the first report in comment order when two have the same time', () => {
    const found = requestReports([
      { body: serenity(60), createdAt: AT, commentUrl: `${URL_20}#c1` },
      { body: serenity(80), createdAt: AT, commentUrl: `${URL_20}#c2` },
    ]);
    expect(found.reports).toHaveLength(2);
    expect(found.reportTexts).toEqual([
      { at: AT, body: serenity(60), commentUrl: `${URL_20}#c1` },
    ]);
  });

  it('reads the report fields from the comment as given, before the text is cut', () => {
    const body = serenity(
      85,
      `${'x'.repeat(REPORT_TEXT_LIMIT)}\nGates: 1 failed.`,
    );
    const found = requestReports([{ body, createdAt: AT, commentUrl: null }]);
    expect(found.report?.gatesPassed).toBe(false);
    expect(found.reportTexts[0]?.body).not.toContain('Gates: 1 failed.');
    expect(found.reportTexts[0]?.body.endsWith('…')).toBe(true);
  });
});
