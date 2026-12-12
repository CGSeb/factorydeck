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
