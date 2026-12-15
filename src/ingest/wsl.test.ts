import { describe, expect, it } from 'vitest';
import { wslPath } from './wsl.ts';

describe('wslPath', () => {
  it('reads a Windows drive path as its WSL mount', () => {
    expect(wslPath('D:\\Dev\\x')).toBe('/mnt/d/Dev/x');
    expect(wslPath('c:\\')).toBe('/mnt/c');
    expect(wslPath('E:/Work/app/')).toBe('/mnt/e/Work/app');
  });

  it('keeps a POSIX path and a UNC path', () => {
    expect(wslPath('/home/dev/app')).toBe('/home/dev/app');
    expect(wslPath('\\\\server\\share\\app')).toBe('\\\\server\\share\\app');
  });
});

describe('the trailing separators of a Windows path', () => {
  it('drops every trailing / and \\', () => {
    expect(wslPath('D:\\Dev\\x\\\\/')).toBe('/mnt/d/Dev/x');
    expect(wslPath('D:\\\\\\')).toBe('/mnt/d');
  });

  it('keeps a long run of separators that a name ends', () => {
    expect(wslPath(`D:\\${'\\'.repeat(10_000)}x`)).toBe(
      `/mnt/d/${'/'.repeat(10_000)}x`,
    );
  });
});
