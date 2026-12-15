import {
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
} from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  type SettingsTab,
  isWithin,
  panelScroll,
  settingsTabOf,
  settingsTabPath,
} from './project-settings-tabs.ts';
import { projectSettingsPath } from './projects-view.ts';

export interface SettingsTabRoute {
  tab: SettingsTab;
  idOf: (tab: SettingsTab) => string;
  panelIdOf: (tab: SettingsTab) => string;
  onSelect: (tab: SettingsTab) => void;
  stays: (pathname: string) => boolean;
}

function stickyBottom(element: Element | null | undefined): number {
  if (element === null || element === undefined) return 0;
  return getComputedStyle(element).position === 'sticky'
    ? element.getBoundingClientRect().bottom
    : 0;
}

function useScrollToPanel(
  tab: SettingsTab,
  panelIdOf: (tab: SettingsTab) => string,
  titleRef: RefObject<HTMLElement | null>,
): void {
  const shown = useRef(tab);
  useLayoutEffect(() => {
    if (shown.current === tab) return;
    shown.current = tab;
    const panel = document.getElementById(panelIdOf(tab));
    if (panel === null) return;
    const move = panelScroll(
      panel.getBoundingClientRect().top,
      stickyBottom(titleRef.current?.closest('.fd-page-header')),
    );
    if (move !== undefined) window.scrollBy({ top: move });
  }, [tab, panelIdOf, titleRef]);
}

export function useSettingsTabRoute(
  rest: string | undefined,
  slug: string,
  titleRef: RefObject<HTMLElement | null>,
): SettingsTabRoute {
  const navigate = useNavigate();
  const { search } = useLocation();
  const { tab, exact } = settingsTabOf(rest);
  const base = projectSettingsPath(slug);
  useEffect(() => {
    if (!exact) void navigate({ pathname: base, search }, { replace: true });
  }, [exact, base, search, navigate]);
  const id = useId();
  const idOf = useCallback((shown: SettingsTab) => `${id}tab-${shown}`, [id]);
  const panelIdOf = useCallback(
    (shown: SettingsTab) => `${id}panel-${shown}`,
    [id],
  );
  useScrollToPanel(tab, panelIdOf, titleRef);
  const stays = useCallback(
    (pathname: string) => isWithin(pathname, base),
    [base],
  );
  const onSelect = (next: SettingsTab): void => {
    if (next === tab) return;
    void navigate({ pathname: settingsTabPath(base, next), search });
  };
  return { tab, idOf, panelIdOf, onSelect, stays };
}
