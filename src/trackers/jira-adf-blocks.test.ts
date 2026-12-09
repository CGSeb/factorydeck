import { describe, expect, it } from 'vitest';
import { adfToText } from './jira-adf.ts';

type Node = Record<string, unknown>;

const text = (value: string): Node => ({ type: 'text', text: value });
const para = (...content: Node[]): Node => ({ type: 'paragraph', content });
const doc = (...content: Node[]): Node => ({
  type: 'doc',
  version: 1,
  content,
});
const item = (...content: Node[]): Node => ({ type: 'listItem', content });
const bullets = (...items: Node[]): Node => ({
  type: 'bulletList',
  content: items,
});

describe('adfToText with blocks beside other nodes', () => {
  it('keeps blocks apart from a node that is not a block beside them', () => {
    const task = (value: string): Node => ({
      type: 'taskItem',
      content: [text(value)],
    });
    expect(
      adfToText(
        doc(
          para(text('Question one?')),
          { type: 'taskList', content: [task('do x'), task('do y')] },
          para(text('Question two?')),
        ),
      ),
    ).toBe('Question one?\n\ndo xdo y\n\nQuestion two?');
    expect(
      adfToText(
        doc(
          para(text('A')),
          {
            type: 'decisionList',
            content: [{ type: 'decisionItem', content: [text('decided')] }],
          },
          bullets(item(para(text('i')))),
        ),
      ),
    ).toBe('A\n\ndecided\n\n- i');
    expect(
      adfToText(doc(para(text('A')), { type: 'extension' }, para(text('B')))),
    ).toBe('A\n\nB');
    expect(
      adfToText(
        doc({
          type: 'blockquote',
          content: [
            para(text('A')),
            { type: 'placeholder', content: [text('b')] },
            text('c'),
            para(text('D')),
          ],
        }),
      ),
    ).toBe('> A\n>\n> bc\n>\n> D');
  });
});
