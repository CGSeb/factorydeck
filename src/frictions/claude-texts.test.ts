import { describe, expect, it } from 'vitest';
import { hookMessage, withoutErrorTag } from './claude-texts.ts';

describe('hookMessage', () => {
  it('drops the label of the refusing hook', () => {
    expect(hookMessage('[~/hooks/check.sh]: Checks fail')).toBe('Checks fail');
    expect(hookMessage('[make check] no colon')).toBe('no colon');
    expect(hookMessage('checks fail')).toBe('checks fail');
    expect(hookMessage(undefined)).toBe('');
  });
});

describe('withoutErrorTag', () => {
  it('keeps the inner text of a tool error wrapper tag, closed or not', () => {
    expect(
      withoutErrorTag('  <tool_use_error>Read it first.</tool_use_error>\n'),
    ).toBe('Read it first.');
    expect(withoutErrorTag('<tool_use_error>No closing tag')).toBe(
      'No closing tag',
    );
  });
});
