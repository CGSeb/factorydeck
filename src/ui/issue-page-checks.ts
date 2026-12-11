import { expect, within } from 'storybook/test';

export async function expectNoTokens(
  canvasElement: HTMLElement,
): Promise<void> {
  const canvas = within(canvasElement);
  await expect(
    canvas.getByRole('group', { name: 'Tokens by role' }),
  ).toHaveTextContent(/^—$/);
  await expect(
    canvas.getByText('Tokens', { selector: 'p' }).closest('div'),
  ).toHaveTextContent(/^Tokens0/);
}
