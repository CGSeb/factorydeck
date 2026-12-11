import { within } from 'storybook/test';

export function cellOf(canvasElement: HTMLElement, name: string): HTMLElement {
  const cell = within(canvasElement)
    .getByRole('button', { name })
    .closest<HTMLElement>('.fd-group-strip-cell');
  if (cell === null) throw new Error(`No cell for ${name}`);
  return cell;
}
