import { expect, userEvent, within } from 'storybook/test';
import { BUILT_IN_RULES } from './BuiltInRules.tsx';

export function builtInButton(scope: HTMLElement): HTMLElement {
  return within(scope).getByRole('button', { name: BUILT_IN_RULES });
}

export function builtInTable(scope: HTMLElement): HTMLElement | null {
  return within(scope).queryByRole('table', { name: BUILT_IN_RULES });
}

export async function openBuiltIn(scope: HTMLElement): Promise<HTMLElement> {
  const button = await within(scope).findByRole('button', {
    name: BUILT_IN_RULES,
  });
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await userEvent.click(button);
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  return within(scope).getByRole('table', { name: BUILT_IN_RULES });
}

export function builtInHeaders(table: HTMLElement): string[] {
  return within(table)
    .getAllByRole('columnheader')
    .map((cell) => cell.textContent);
}

export function builtInCells(table: HTMLElement): string[][] {
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    );
}

export function editorRows(scope: HTMLElement): HTMLElement[] {
  const [editor] = within(scope).getAllByRole('table');
  if (editor === undefined) throw new Error('No rules table');
  return within(editor).getAllByRole('row').slice(1);
}
