// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { type ReactElement, useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DialogShell } from './DialogShell.tsx';
import { useDialogFocus } from './dialog-focus.ts';
import { animationTime, useLeaveSoftly } from './leave-softly.ts';

let leaveTime = '0.18s';
const realStyle = window.getComputedStyle.bind(window);

function animatedStyle(
  element: Element,
  pseudo?: string | null,
): CSSStyleDeclaration {
  const style = realStyle(element, pseudo);
  if (!(element instanceof HTMLElement) || element.dataset.leaving !== 'true')
    return style;
  const animation: Record<string, string> = {
    animationName: 'fd-fade-out',
    animationDuration: leaveTime,
    animationDelay: '0s',
  };
  return new Proxy(style, {
    get(target, property) {
      if (typeof property === 'string' && property in animation)
        return animation[property];
      const value: unknown = Reflect.get(target, property, target);
      if (typeof value !== 'function') return value;
      const method = value as (...args: unknown[]) => unknown;
      return method.bind(target);
    },
  });
}

function ghosts(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-leaving]')];
}

function endAnimation(element: HTMLElement): void {
  fireEvent(element, new Event('animationend', { bubbles: true }));
}

function TestDialog({
  title,
  onClose,
}: {
  title: string;
  onClose: () => void;
}): ReactElement {
  const panel = useRef<HTMLDivElement>(null);
  const cancel = useDialogFocus(onClose, panel);
  return (
    <DialogShell
      panel={panel}
      labelledBy={`${title}-title`}
      onBackdrop={onClose}
    >
      <h2 id={`${title}-title`}>{title}</h2>
      <input aria-label="Email" defaultValue="" />
      <button type="button" ref={cancel} onClick={onClose}>
        Cancel
      </button>
    </DialogShell>
  );
}

function Page(): ReactElement {
  const [open, setOpen] = useState<'first' | 'second' | undefined>();
  return (
    <div>
      <button type="button" onClick={() => setOpen('first')}>
        Open
      </button>
      <button type="button" onClick={() => setOpen('second')}>
        Swap
      </button>
      {open !== undefined && (
        <TestDialog
          key={open}
          title={open}
          onClose={() => {
            setOpen(undefined);
          }}
        />
      )}
    </div>
  );
}

function StackedPage(): ReactElement {
  const [prompt, setPrompt] = useState(false);
  return (
    <div>
      <TestDialog title="tracker" onClose={() => {}} />
      <button type="button" onClick={() => setPrompt(true)}>
        Ask
      </button>
      {prompt && (
        <TestDialog
          title="prompt"
          onClose={() => {
            setPrompt(false);
          }}
        />
      )}
    </div>
  );
}

function Menu(): ReactElement {
  const list = useRef<HTMLUListElement>(null);
  useLeaveSoftly(list, 'menu');
  return (
    <ul ref={list} role="menu" aria-label="Actions">
      <li role="none">
        <button type="button" role="menuitem">
          Copy
        </button>
      </li>
    </ul>
  );
}

function MenuOwner(): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen((value) => !value)}>
        Menu
      </button>
      {open && <Menu />}
    </div>
  );
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

describe('useLeaveSoftly', () => {
  beforeEach(() => {
    leaveTime = '0.18s';
    vi.spyOn(window, 'getComputedStyle').mockImplementation(animatedStyle);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    for (const ghost of ghosts()) ghost.remove();
  });

  it('keeps an inert copy of a closed dialog until its animation ends, and gives the focus back at once', async () => {
    render(<Page />);
    const opener = screen.getByRole('button', { name: 'Open' });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), {
      target: { value: 'sam@example.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
    const [ghost] = ghosts();
    if (ghost === undefined) throw new Error('No leaving dialog');
    expect(ghost.classList.contains('fd-dialog-backdrop')).toBe(true);
    expect(ghost.getAttribute('aria-hidden')).toBe('true');
    expect(ghost.hasAttribute('inert')).toBe(false);
    expect(ghost.querySelector('.fd-dialog')?.hasAttribute('inert')).toBe(true);
    expect(ghost.querySelector('[id]')).toBeNull();
    expect(ghost.querySelector('input')?.value).toBe('sam@example.test');
    endAnimation(ghost.querySelector<HTMLElement>('.fd-dialog') ?? ghost);
    expect(ghost.isConnected).toBe(true);
    endAnimation(ghost);
    expect(ghost.isConnected).toBe(false);
  });

  it('lets no click through the fading backdrop to the page', async () => {
    const onPageClick = vi.fn<() => void>();
    document.body.addEventListener('click', onPageClick);
    document.body.addEventListener('pointerdown', onPageClick);
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    onPageClick.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    onPageClick.mockClear();
    await settle();
    const [ghost] = ghosts();
    if (ghost === undefined) throw new Error('No leaving dialog');
    fireEvent.click(ghost);
    fireEvent.pointerDown(ghost);
    expect(onPageClick).not.toHaveBeenCalled();
    document.body.removeEventListener('click', onPageClick);
    document.body.removeEventListener('pointerdown', onPageClick);
  });

  it('removes a dialog at once when no animation runs', async () => {
    leaveTime = '0s';
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await settle();
    expect(ghosts()).toEqual([]);
    expect(document.querySelector('.fd-dialog-backdrop')).toBeNull();
  });

  it('removes a dialog at once when its page goes away', async () => {
    const { unmount } = render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    unmount();
    await settle();
    expect(ghosts()).toEqual([]);
  });

  it('lets only the new dialog show when one closes and another opens in the same action', async () => {
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.click(screen.getByRole('button', { name: 'Swap', hidden: true }));
    await settle();
    expect(ghosts()).toEqual([]);
    expect(document.querySelectorAll('.fd-dialog-backdrop')).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: 'second' })).toBeTruthy();
  });

  it('fades a dialog that closes over a dialog still open under it', async () => {
    render(<StackedPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask', hidden: true }));
    const prompt = screen.getByRole('dialog', { name: 'prompt' });
    fireEvent.click(
      within(prompt).getByRole('button', { name: 'Cancel', hidden: true }),
    );
    await settle();
    expect(screen.queryByRole('dialog', { name: 'prompt' })).toBeNull();
    expect(
      screen.getByRole('dialog', { name: 'tracker', hidden: true }),
    ).toBeTruthy();
    expect(ghosts()).toHaveLength(1);
  });

  it('removes a fading dialog when another one opens', async () => {
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await settle();
    expect(ghosts()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Swap' }));
    expect(ghosts()).toEqual([]);
    expect(document.querySelectorAll('.fd-dialog-backdrop')).toHaveLength(1);
  });

  it('fades a menu out inert, and reopens it at once from its trigger', async () => {
    render(<MenuOwner />);
    const trigger = screen.getByRole('button', { name: 'Menu' });
    fireEvent.click(trigger);
    fireEvent.click(trigger);
    await settle();
    const [ghost] = ghosts();
    if (ghost === undefined) throw new Error('No leaving menu');
    expect(ghost.hasAttribute('inert')).toBe(true);
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(trigger);
    expect(ghosts()).toEqual([]);
    expect(screen.getByRole('menu', { name: 'Actions' })).toBeTruthy();
  });
});

describe('animationTime', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['none', '0.18s', '0s', 0],
    ['', '', '', 0],
    ['fd-fade-out', '180ms', '0s', 180],
    ['fd-fade-out', '0s', '0s', 0],
    ['fd-a, fd-b', '0.1s, 0.2s', '0s, 50ms', 250],
  ])('reads %s for %s after %s as %d ms', (name, duration, delay, time) => {
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      animationName: name,
      animationDuration: duration,
      animationDelay: delay,
    } as CSSStyleDeclaration);
    expect(animationTime(document.body)).toBe(time);
  });
});
