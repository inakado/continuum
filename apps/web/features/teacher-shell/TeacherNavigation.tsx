"use client";

import { createContext, useContext, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';

type Origin = { id: string; left: number; width: number; scroll: number };
type Group = 'sections' | 'works' | 'local';
type Origins = Partial<Record<Group, Origin>>;
const NavigationContext = createContext<RefObject<Origins> | null>(null);

// Шапка монтируется заново на каждом маршруте. Между ними сохраняется только положение индикатора.
export function TeacherNavigationProvider({ children }: { children: ReactNode }) {
  const origin = useRef<Origins>({});
  return <NavigationContext.Provider value={origin}>{children}</NavigationContext.Provider>;
}

function reveal(nav: HTMLElement, link: HTMLElement) {
  const edge = nav.getBoundingClientRect();
  const item = link.getBoundingClientRect();
  if (item.left < edge.left + 16) nav.scrollLeft += item.left - edge.left - 20;
  else if (item.right > edge.right - 16) nav.scrollLeft += item.right - edge.right + 20;
}

export function useTeacherNavigation(active?: string, group: Group = 'sections') {
  const navigation = useRef<HTMLElement>(null);
  const local = useRef<Origins>({});
  const shared = useContext(NavigationContext);
  const origin = group === 'local' ? local : shared ?? local;
  useLayoutEffect(() => {
    const nav = navigation.current;
    const link = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    const indicator = link?.querySelector('span[aria-hidden]');
    const from = origin.current[group];
    delete origin.current[group];
    if (!active || !nav || !link || !indicator) return;

    if (from) nav.scrollLeft = from.scroll;
    const showActive = () => reveal(nav, link);
    showActive();
    const target = indicator.getBoundingClientRect();
    let movement: Animation | undefined;
    if (from && from.id !== active && from.width && target.width &&
        typeof indicator.animate === 'function' && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      movement = indicator.animate([
        { transform: `translateX(${from.left - target.left}px) scaleX(${from.width / target.width})` },
        { transform: 'none' },
      ], { duration: 180, easing: 'cubic-bezier(.22,.68,.28,1)' });
    }
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(showActive) : null;
    observer?.observe(nav);
    observer?.observe(link);
    return () => {
      observer?.disconnect();
      // При быстром возврате нужна видимая позиция, а у следующей цели — исходная геометрия.
      const { left, width } = indicator.getBoundingClientRect();
      movement?.cancel();
      const snapshot = { id: active, left, width, scroll: nav.scrollLeft };
      origin.current[group] = snapshot;
      // Если на следующей странице группы нет, не переносим её позицию дальше.
      queueMicrotask(() => {
        if (origin.current[group] === snapshot) delete origin.current[group];
      });
    };
  }, [active, group, origin]);
  return navigation;
}
