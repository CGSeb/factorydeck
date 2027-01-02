// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { writeClipboard } from './clipboard.ts';

function stubClipboard(clipboard: unknown): void {
  vi.stubGlobal('navigator', { clipboard });
}

function stubExecCommand(run: () => boolean): void {
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value: run,
  });
}

describe('writeClipboard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'execCommand');
    document.body.replaceChildren();
  });

  it('uses the clipboard API when the page has it', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(() =>
      Promise.resolve(),
    );
    stubClipboard({ writeText });
    await writeClipboard('# Report');
    expect(writeText).toHaveBeenCalledWith('# Report');
  });

  it('fails when the clipboard API refuses', async () => {
    stubClipboard({ writeText: () => Promise.reject(new Error('Denied')) });
    await expect(writeClipboard('# Report')).rejects.toThrow('Denied');
  });

  it('copies the text as a selection on a page without the clipboard API', async () => {
    stubClipboard(undefined);
    let selected: string | undefined;
    stubExecCommand(() => {
      selected = document.getSelection()?.toString();
      return true;
    });
    await writeClipboard('# Report\n\n- one');
    expect(selected).toBe('# Report\n\n- one');
    expect(document.body.childElementCount).toBe(0);
  });

  it('fails, and leaves nothing on the page, when the browser refuses the selection', async () => {
    stubClipboard(undefined);
    stubExecCommand(() => false);
    await expect(writeClipboard('# Report')).rejects.toThrow('refused');
    expect(document.body.childElementCount).toBe(0);
  });
});
