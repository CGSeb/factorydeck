// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react';
import type { Window as HappyWindow } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blockStorage } from '../../test/blocked-storage.ts';
import { Sidebar } from './Sidebar.tsx';
import { linkGroups } from './sidebar-links.ts';
import {
  MOTION_GRACE_MS,
  SIDEBAR_KEY,
  readFold,
  transitionMs,
} from './sidebar-state.ts';

const links = [
  { label: 'Overview', icon: 'overview', href: '#overview', current: true },
  { label: 'Jobs', icon: 'jobs', href: '#jobs', current: false },
] as const;

function setWidth(width: number): void {
  (window as unknown as HappyWindow).happyDOM.setViewport({
    width,
    height: 800,
  });
}

describe('readFold', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('starts expanded when the key is missing', () => {
    expect(readFold()).toBe('expanded');
  });

  it('restores a kept collapsed or expanded choice', () => {
    window.localStorage.setItem(SIDEBAR_KEY, 'collapsed');
    expect(readFold()).toBe('collapsed');
    window.localStorage.setItem(SIDEBAR_KEY, 'expanded');
    expect(readFold()).toBe('expanded');
  });

  it.each(['', 'Collapsed', ' collapsed', 'folded', 'true'])(
    'starts expanded when the key holds %j',
    (value) => {
      window.localStorage.setItem(SIDEBAR_KEY, value);
      expect(readFold()).toBe('expanded');
    },
  );

  it('starts expanded when localStorage throws', () => {
    blockStorage('getItem');
    expect(readFold()).toBe('expanded');
  });
});

describe('Sidebar across the 768 px breakpoint', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    setWidth(1024);
  });

  it('shows the sidebar from 768 px and the menu bar below', () => {
    setWidth(768);
    render(<Sidebar links={links} />);
    expect(screen.getByRole('complementary')).toBeDefined();
    expect(
      screen.queryByRole('button', { name: 'Open navigation' }),
    ).toBeNull();
    cleanup();
    setWidth(767);
    render(<Sidebar links={links} />);
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Open navigation' }),
    ).toBeDefined();
  });

  it('closes the drawer and shows the kept fold when the window grows', () => {
    window.localStorage.setItem(SIDEBAR_KEY, 'collapsed');
    setWidth(360);
    render(<Sidebar links={links} />);
    act(() => {
      screen.getByRole('button', { name: 'Open navigation' }).click();
    });
    expect(screen.getByRole('complementary').getAttribute('data-folded')).toBe(
      'false',
    );
    act(() => {
      setWidth(1280);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('complementary').getAttribute('data-folded')).toBe(
      'true',
    );
  });

  it('keeps folding when localStorage cannot be written', () => {
    blockStorage('setItem');
    render(<Sidebar links={links} />);
    act(() => {
      screen.getByRole('button', { name: 'Collapse sidebar' }).click();
    });
    expect(screen.getByRole('complementary').getAttribute('data-folded')).toBe(
      'true',
    );
  });
});

describe('transitionMs', () => {
  it.each([
    ['', 0],
    ['0s', 0],
    ['360ms', 360],
    ['0.28s', 280],
    ['0s, 0.36s', 360],
    ['auto', 0],
  ])('reads %j as %i ms', (duration, ms) => {
    expect(transitionMs(duration)).toBe(ms);
  });
});

describe('linkGroups', () => {
  const link = (href: string, group?: string) =>
    ({ label: href, icon: 'jobs', href, current: false, group }) as const;

  it('cuts the links into runs of one group, in order', () => {
    expect(
      linkGroups([
        link('a', 'x'),
        link('b', 'x'),
        link('c', 'y'),
        link('d', 'z'),
      ]).map((group) => group.map(({ href }) => href)),
    ).toEqual([['a', 'b'], ['c'], ['d']]);
  });

  it('keeps links without a group together, and no links as no group', () => {
    expect(linkGroups([link('a'), link('b')])).toHaveLength(1);
    expect(linkGroups([])).toEqual([]);
  });
});

function shownFolded(): string | null {
  return screen.getByRole('complementary').getAttribute('data-folded');
}

function transitionEnd(
  propertyName: string,
  type: 'transitionend' | 'transitioncancel' = 'transitionend',
): Event {
  const event = new Event(type, { bubbles: true });
  Object.defineProperty(event, 'propertyName', { value: propertyName });
  return event;
}

function motion(): string | null {
  return screen.getByRole('complementary').getAttribute('data-motion');
}

describe('Sidebar fold motion', () => {
  let style: HTMLStyleElement | undefined;
  function withDuration(duration: string): void {
    style = document.createElement('style');
    style.textContent = `.fd-sidebar { transition-duration: ${duration}; }`;
    document.head.append(style);
  }
  beforeEach(() => {
    window.localStorage.clear();
    setWidth(1280);
  });
  afterEach(() => {
    style?.remove();
    style = undefined;
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('switches to the folded layout at the start of folding', () => {
    withDuration('280ms');
    render(<Sidebar links={links} />);
    act(() => {
      screen.getByRole('button', { name: 'Collapse sidebar' }).click();
    });
    expect(shownFolded()).toBe('true');
    expect(motion()).toBe('folding');
    act(() => {
      screen.getByRole('complementary').dispatchEvent(transitionEnd('width'));
    });
    expect(motion()).toBeNull();
  });

  it('keeps the folded layout until the width transition of unfolding ends', () => {
    window.localStorage.setItem(SIDEBAR_KEY, 'collapsed');
    withDuration('360ms');
    render(<Sidebar links={links} />);
    act(() => {
      screen.getByRole('button', { name: 'Expand sidebar' }).click();
    });
    expect(shownFolded()).toBe('true');
    expect(motion()).toBe('unfolding');
    expect(
      screen
        .getByRole('button', { name: 'Collapse sidebar' })
        .getAttribute('aria-expanded'),
    ).toBe('true');
    act(() => {
      screen
        .getByRole('link', { name: 'Overview' })
        .dispatchEvent(transitionEnd('background-color'));
    });
    expect(shownFolded()).toBe('true');
    act(() => {
      screen.getByRole('complementary').dispatchEvent(transitionEnd('width'));
    });
    expect(shownFolded()).toBe('false');
    expect(motion()).toBeNull();
  });

  it('keeps the folded layout when a fold reversed mid-motion cancels its transition', () => {
    withDuration('280ms');
    render(<Sidebar links={links} />);
    act(() => {
      screen.getByRole('button', { name: 'Collapse sidebar' }).click();
    });
    act(() => {
      screen.getByRole('button', { name: 'Expand sidebar' }).click();
    });
    expect(motion()).toBe('unfolding');
    act(() => {
      screen
        .getByRole('complementary')
        .dispatchEvent(transitionEnd('width', 'transitioncancel'));
    });
    expect(shownFolded()).toBe('true');
    expect(motion()).toBe('unfolding');
    act(() => {
      screen.getByRole('complementary').dispatchEvent(transitionEnd('width'));
    });
    expect(shownFolded()).toBe('false');
    expect(motion()).toBeNull();
  });

  it('ends the unfolding after its duration when no transition event comes', () => {
    vi.useFakeTimers();
    window.localStorage.setItem(SIDEBAR_KEY, 'collapsed');
    withDuration('360ms');
    render(<Sidebar links={links} />);
    act(() => {
      screen.getByRole('button', { name: 'Expand sidebar' }).click();
    });
    act(() => {
      vi.advanceTimersByTime(359);
    });
    expect(shownFolded()).toBe('true');
    act(() => {
      vi.advanceTimersByTime(MOTION_GRACE_MS + 1);
    });
    expect(shownFolded()).toBe('false');
  });

  it('unfolds at once without a transition, as under reduced motion', () => {
    window.localStorage.setItem(SIDEBAR_KEY, 'collapsed');
    withDuration('0ms');
    render(<Sidebar links={links} />);
    act(() => {
      screen.getByRole('button', { name: 'Expand sidebar' }).click();
    });
    expect(shownFolded()).toBe('false');
    expect(motion()).toBeNull();
  });
});

describe('Sidebar project peek', () => {
  let style: HTMLStyleElement | undefined;
  afterEach(() => {
    style?.remove();
    cleanup();
  });

  it('unfolds at once, with no motion, and opens the select', () => {
    style = document.createElement('style');
    style.textContent = '.fd-sidebar { transition-duration: 360ms; }';
    document.head.append(style);
    window.localStorage.setItem(SIDEBAR_KEY, 'collapsed');
    const control = vi.fn<(open: boolean) => void>();
    render(
      <Sidebar
        links={links}
        project={{
          label: 'All projects',
          render: ({ defaultOpen }) => {
            control(defaultOpen);
            return <span>Select</span>;
          },
        }}
      />,
    );
    act(() => {
      screen.getByRole('button', { name: 'Project: All projects' }).click();
    });
    const aside = screen.getByRole('complementary');
    expect(aside.getAttribute('data-folded')).toBe('false');
    expect(aside.hasAttribute('data-instant')).toBe(true);
    expect(aside.hasAttribute('data-motion')).toBe(false);
    expect(control).toHaveBeenLastCalledWith(true);
  });
});
