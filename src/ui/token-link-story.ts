import { expect, within } from 'storybook/test';
import type { TokenLink } from './token-links.ts';

export async function expectTokenLink(
  scope: HTMLElement,
  link: TokenLink,
  error?: string,
): Promise<void> {
  const field = within(scope).getByLabelText('Token');
  const anchor = within(scope).getByRole('link', {
    name: `${link.label} (opens in a new tab)`,
  });
  await expect(anchor).toHaveAttribute('href', link.href);
  await expect(anchor).toHaveAttribute('target', '_blank');
  await expect(anchor).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(field).toHaveAccessibleDescription(
    error === undefined ? link.hint : `${link.hint} ${error}`,
  );
  const lines = [...(field.parentElement?.children ?? [])].map((element) =>
    element.tagName === 'P' ? element.textContent : element.tagName,
  );
  await expect(lines).toEqual([
    'LABEL',
    'INPUT',
    `${link.label} (opens in a new tab)`,
    link.hint,
    error ?? '',
  ]);
}

export async function expectNoTokenLink(scope: HTMLElement): Promise<void> {
  await expect(
    within(scope).queryByRole('link', { name: /^Create a token on/ }),
  ).toBeNull();
  await expect(
    within(scope).queryByText(/^Classic token|^Fine-grained|^Token with/),
  ).toBeNull();
}
