import { expect } from 'storybook/test';
import { RISE_CLASS } from './DataTable.tsx';
import type { HeldMotionTimer } from './motion-timer.ts';

export function groupToggleTexts(root: HTMLElement): string[] {
  return [...root.querySelectorAll('.fd-group-toggle')].map(
    (toggle) => toggle.textContent,
  );
}

export function groupNoteTexts(root: HTMLElement): string[] {
  return [...root.querySelectorAll('.fd-group-note')].map(
    (note) => note.textContent,
  );
}

export function groupTableNames(root: HTMLElement): string[] {
  return [...root.querySelectorAll('table.fd-grouped-table')].map((table) => {
    const id = table.getAttribute('aria-labelledby');
    return id === null
      ? (table.getAttribute('aria-label') ?? '')
      : (root.ownerDocument.getElementById(id)?.textContent ?? '');
  });
}

export function groupTableHeadings(table: HTMLElement): string[] {
  return [...table.querySelectorAll('thead th[scope="col"]')].map(
    (cell) => cell.textContent,
  );
}

export function groupedCard(root: HTMLElement, name: string): HTMLElement {
  const card = [
    ...root.querySelectorAll<HTMLElement>('section.fd-grouped-card'),
  ].find((section) => section.getAttribute('aria-label') === name);
  if (card === undefined) throw new Error(`No card named ${name}`);
  return card;
}

export interface GroupTablesCheck {
  card: HTMLElement;
  open: string[];
  folded: string[];
}

export function checkGroupTables(
  card: HTMLElement,
  headings: readonly string[],
): GroupTablesCheck {
  const open: string[] = [];
  const folded: string[] = [];
  for (const group of card.querySelectorAll('.fd-grouped-group')) {
    const nameId = group
      .querySelector('table')
      ?.getAttribute('aria-labelledby');
    const name =
      group.querySelector('.fd-group-toggle [id]')?.textContent ?? '';
    const table = group.querySelector<HTMLElement>('table');
    if (table === null) {
      folded.push(name);
      continue;
    }
    const named = card.ownerDocument.getElementById(nameId ?? '');
    const shown = groupTableHeadings(table);
    if (named?.textContent !== name || shown.join('|') !== headings.join('|')) {
      throw new Error(
        `Group ${name}: table named ${named?.textContent ?? 'nothing'}, headings ${shown.join(', ')}`,
      );
    }
    open.push(name);
  }
  return { card, open, folded };
}

const UNIT = '.fd-figure, button, a, span[data-tone], .fd-job-tag';

function shown(element: Element, cell: Element): boolean {
  for (
    let at: Element | null = element;
    at !== null && at !== cell.parentElement;
    at = at.parentElement
  ) {
    const style = getComputedStyle(at);
    if (at.hasAttribute('hidden') || style.visibility === 'hidden') {
      return false;
    }
    if (style.clip !== 'auto' && style.clip !== '') return false;
  }
  return true;
}

function clipped(element: Element): boolean {
  return element.scrollWidth > element.clientWidth + 1;
}

function lines(node: Node): number {
  const range = node.ownerDocument?.createRange();
  if (range === undefined) return 0;
  range.selectNodeContents(node);
  return new Set(
    [...range.getClientRects()]
      .filter(({ width }) => width > 0)
      .map(({ top }) => Math.round(top)),
  ).size;
}

function unitTexts(cell: Element): Node[] {
  const walker = cell.ownerDocument.createTreeWalker(
    cell,
    NodeFilter.SHOW_TEXT,
  );
  const found: Node[] = [];
  while (walker.nextNode()) {
    const parent = walker.currentNode.parentElement;
    if (
      parent === null ||
      (walker.currentNode.textContent ?? '').trim() === ''
    ) {
      continue;
    }
    const unit =
      parent.closest(UNIT) ??
      (cell.matches('.fd-num') && cell.querySelector('.fd-figure') === null
        ? cell
        : null);
    if (unit !== null && cell.contains(unit) && shown(parent, cell)) {
      found.push(walker.currentNode);
    }
  }
  return found;
}

export function clippedOrWrapped(card: HTMLElement): string[] {
  if (card.getBoundingClientRect().width === 0) return [];
  const faults: string[] = [];
  for (const table of card.querySelectorAll<HTMLElement>(
    'table.fd-grouped-table',
  )) {
    const headings = [...table.querySelectorAll('thead tr > *')].map(
      (cell) => cell.textContent,
    );
    for (const row of table.querySelectorAll('tr')) {
      [...row.children].forEach((cell, index) => {
        if (cell.matches('tbody th[scope="row"]')) return;
        const where = `${headings[index] ?? String(index)} "${cell.textContent.trim()}"`;
        const inside = [cell, ...cell.querySelectorAll('*')];
        if (
          inside.some((element) => shown(element, cell) && clipped(element))
        ) {
          faults.push(`clipped: ${where}`);
        }
        if (unitTexts(cell).some((text) => lines(text) > 1)) {
          faults.push(`wraps: ${where}`);
        }
      });
    }
  }
  return faults;
}

export function checkNothingClipped(card: HTMLElement): void {
  const faults = clippedOrWrapped(card);
  if (faults.length > 0) throw new Error(faults.join('\n'));
}

export async function checkFirstPaint(
  card: HTMLElement,
  held: HeldMotionTimer,
  tables: number,
): Promise<void> {
  const rows = [
    ...card.querySelectorAll<HTMLElement>('table.fd-grouped-table tbody > tr'),
  ].filter((row) => row.querySelector('.fd-show-more') === null);
  const risen = rows.filter((row) => row.classList.contains(RISE_CLASS));
  await expect(rows.length).toBeGreaterThan(0);
  await expect(risen).toEqual(rows.slice(0, 8));
  await expect(risen.map((row) => row.style.animationDelay)).toEqual(
    risen.map(
      (_, index) => `calc(${String(index)} * var(--fd-motion-stagger))`,
    ),
  );
  await expect(new Set(risen.map((row) => row.closest('table'))).size).toBe(
    tables,
  );
  await expect(
    card.querySelector(`thead .${RISE_CLASS}, article.${RISE_CLASS}`),
  ).toBeNull();
  held.release();
  await expect(card.querySelector(`.${RISE_CLASS}`)).toBeNull();
}
