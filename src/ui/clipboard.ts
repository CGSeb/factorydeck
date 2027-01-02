export type WriteClipboard = (text: string) => Promise<void>;

function copySelection(text: string): boolean {
  const selection = document.getSelection();
  if (selection === null) return false;
  const previous = Array.from({ length: selection.rangeCount }, (_, index) =>
    selection.getRangeAt(index),
  );
  const holder = document.createElement('span');
  holder.textContent = text;
  holder.setAttribute('aria-hidden', 'true');
  holder.style.cssText =
    'position:fixed;top:0;clip-path:inset(50%);white-space:pre;user-select:text;-webkit-user-select:text';
  const setPlainText = (event: ClipboardEvent): void => {
    if (event.clipboardData === null) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    event.clipboardData.setData('text/plain', text);
  };
  document.body.append(holder);
  document.addEventListener('copy', setPlainText, true);
  try {
    selection.selectAllChildren(holder);
    // oxlint-disable-next-line typescript/no-deprecated -- the only way to copy on a page served over plain HTTP
    return document.execCommand('copy');
  } finally {
    document.removeEventListener('copy', setPlainText, true);
    holder.remove();
    selection.removeAllRanges();
    for (const range of previous) selection.addRange(range);
  }
}

/**
 * Writes text to the clipboard. Browsers expose `navigator.clipboard` only on
 * HTTPS and localhost, so a page served over plain HTTP copies a selection.
 */
export const writeClipboard: WriteClipboard = async (text) => {
  const clipboard = navigator.clipboard as Clipboard | undefined;
  if (clipboard !== undefined) {
    await clipboard.writeText(text);
    return;
  }
  if (!copySelection(text)) throw new Error('The browser refused the copy');
};
