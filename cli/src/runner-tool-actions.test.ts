import { describe, expect, it } from 'vitest';
import { toolAction } from './runner/tool-actions.ts';

const places = { project: '/work/app', repo: '/work/app', home: '/home/dev' };

function action(name: string): string {
  return toolAction(name, {}, places);
}

describe('the action of an MCP tool', () => {
  it.each([
    ['mcp__github__create_issue', 'Use github create_issue'],
    ['mcp__a__b__c', 'Use a b__c'],
    ['mcp___a__b', 'Use _a b'],
    ['mcp__a___', 'Use a _'],
    ['mcp_____b', 'Use _ b'],
    ['mcp__a b__c d', 'Use a b c d'],
  ])('reads %j as %j', (name, shown) => {
    expect(action(name)).toBe(shown);
  });

  it.each([
    'mcp__a__',
    'mcp____',
    'mcp__ab',
    'mcp__a\n__b',
    'mcp__a__b\r',
    'mcp__a __b',
    'mcp__a__b ',
    'Mcp__a__b',
  ])('reads %j as a plain tool name', (name) => {
    expect(action(name)).toBe(`Use ${name}`.trimEnd());
  });

  it('reads a long run of __ that a line break ends as a plain tool name', () => {
    const name = `mcp__${'__'.repeat(10_000)}\n`;
    expect(action(name)).toBe(`Use ${name}`.trimEnd());
  });

  it('splits a long run of __ at its first separator', () => {
    const name = `mcp__a${'__'.repeat(10_000)}b`;
    expect(action(name)).toBe(`Use a ${'__'.repeat(9_999)}b`);
  });
});
