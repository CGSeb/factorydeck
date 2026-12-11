// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { type ReactElement, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { REDUCED_MOTION_QUERY } from './design/motion.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetModules();
});

function reduceMotion(): void {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query === REDUCED_MOTION_QUERY,
        media: query,
      }) as MediaQueryList,
  );
}

async function cardScreen(): Promise<() => ReactElement> {
  const { useCardRise } = await import('./card-rise.ts');
  return function Card(): ReactElement {
    const rise = useCardRise();
    const [error, setError] = useState(false);
    return (
      <section className="fd-setup-card" aria-label="Card" {...rise}>
        <button
          type="button"
          onClick={() => {
            setError(true);
          }}
        >
          Sign in
        </button>
        {error && <p>Wrong email or password</p>}
      </section>
    );
  };
}

describe('the card of a screen outside the dashboard', () => {
  it('rises on its first paint and keeps still on a later state change', async () => {
    const Card = await cardScreen();
    render(<Card />);
    const card = screen.getByRole('region', { name: 'Card' });
    expect(card.hasAttribute('data-rise')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Wrong email or password').textContent).not.toBe(
      '',
    );
    expect(screen.getByRole('region', { name: 'Card' })).toBe(card);
  });

  it('does not rise again when another card screen replaces it', async () => {
    const Card = await cardScreen();
    const { unmount } = render(<Card />);
    unmount();
    render(<Card />);
    expect(
      screen.getByRole('region', { name: 'Card' }).hasAttribute('data-rise'),
    ).toBe(false);
  });

  it('does not rise under reduced motion', async () => {
    reduceMotion();
    const Card = await cardScreen();
    render(<Card />);
    expect(
      screen.getByRole('region', { name: 'Card' }).hasAttribute('data-rise'),
    ).toBe(false);
  });
});
