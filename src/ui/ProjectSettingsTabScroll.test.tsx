// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  loaded,
  renderAt,
  selectedTab,
} from './project-settings-route-fixtures.ts';

interface Layout {
  sticky: Partial<Record<'fd-page-header' | 'fd-mobilebar', number>>;
  panelTops: Partial<Record<string, number>>;
}

function stickyOf(element: Element, layout: Layout): number | undefined {
  if (element.classList.contains('fd-page-header'))
    return layout.sticky['fd-page-header'];
  if (element.classList.contains('fd-mobilebar'))
    return layout.sticky['fd-mobilebar'];
  return undefined;
}

function rectOf(top: number, bottom: number): DOMRect {
  return { top, bottom, y: top, height: bottom - top } as DOMRect;
}

function layOut(layout: Layout) {
  const style = globalThis.getComputedStyle;
  vi.spyOn(globalThis, 'getComputedStyle').mockImplementation(
    (element, pseudo) =>
      stickyOf(element, layout) === undefined
        ? style(element, pseudo)
        : ({ position: 'sticky' } as CSSStyleDeclaration),
  );
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const bottom = stickyOf(this, layout);
      if (bottom !== undefined) return rectOf(bottom - 60, bottom);
      const top = layout.panelTops[/panel-(\w+)$/.exec(this.id)?.[1] ?? ''];
      return top === undefined ? rectOf(0, 0) : rectOf(top, top + 400);
    },
  );
  return vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
}

describe('ProjectSettingsPage tab scroll', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    document.querySelector('.fd-mobilebar')?.remove();
  });

  it('scrolls the new panel under the sticky header on a click, Back and Forward, not on the first render', async () => {
    const scrollBy = layOut({
      sticky: { 'fd-page-header': 180 },
      panelTops: { rules: -300, integrations: -400 },
    });
    const router = renderAt('/projects/atlas/rules');
    await loaded();
    expect(scrollBy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('tab', { name: 'Integrations' }));
    await waitFor(() => {
      expect(scrollBy).toHaveBeenLastCalledWith({ top: -580 });
    });
    await act(async () => {
      await router.navigate(-1);
    });
    expect(scrollBy).toHaveBeenLastCalledWith({ top: -480 });
    await act(async () => {
      await router.navigate(1);
    });
    expect(scrollBy).toHaveBeenLastCalledWith({ top: -580 });
    expect(scrollBy).toHaveBeenCalledTimes(3);
  });

  it('turns the browser scroll restoration off while the page is open, and back on when it leaves', async () => {
    window.history.scrollRestoration = 'auto';
    const router = renderAt('/projects/atlas/rules');
    await loaded();
    expect(window.history.scrollRestoration).toBe('manual');
    await act(async () => {
      await router.navigate('/projects');
    });
    await screen.findByText('Project list');
    expect(window.history.scrollRestoration).toBe('auto');
  });

  it('keeps the scroll when the new panel starts under the header', async () => {
    const scrollBy = layOut({
      sticky: { 'fd-page-header': 180 },
      panelTops: { automation: 180 },
    });
    const router = renderAt('/projects/atlas');
    await loaded();
    fireEvent.click(screen.getByRole('tab', { name: 'Automation' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/projects/atlas/automation');
    });
    expect(selectedTab()).toBe('Automation');
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('scrolls the new panel under the sticky top bar when the header does not stick', async () => {
    const topBar = document.createElement('header');
    topBar.className = 'fd-mobilebar';
    document.body.prepend(topBar);
    const scrollBy = layOut({
      sticky: { 'fd-mobilebar': 60 },
      panelTops: { notifications: 30 },
    });
    renderAt('/projects/atlas');
    await loaded();
    fireEvent.click(screen.getByRole('tab', { name: 'Notifications' }));
    await waitFor(() => {
      expect(scrollBy).toHaveBeenCalledWith({ top: -30 });
    });
  });
});
