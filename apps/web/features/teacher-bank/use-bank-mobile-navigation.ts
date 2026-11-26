"use client";

import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { BankListOrigin, useBankFilters } from './use-bank-filters';

function savedOrigin(): BankListOrigin | null {
  const value = window.history.state?.bankListOrigin;
  return value && typeof value.id === 'string' && Number.isFinite(value.scrollY) ? value : null;
}
const mobileQuery = '(max-width: 800px)';
const mobile = () => window.matchMedia(mobileQuery).matches;
const subscribeViewport = (listener: () => void) => {
  const query = window.matchMedia(mobileQuery);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
};

export function useBankMobileNavigation(taskId: string | null, update: ReturnType<typeof useBankFilters>['update']) {
  const isMobile = useSyncExternalStore(subscribeViewport, mobile, () => false);
  const sidebar = useRef<HTMLElement>(null);
  const reader = useRef<HTMLElement>(null);
  const origin = useRef<BankListOrigin | null>(null);
  const previous = useRef(taskId);
  const intent = useRef<'forward' | 'back' | null>(null);

  function select(id: string) {
    if (!mobile()) {
      update({ taskId: id });
      return;
    }
    if (taskId) {
      // Paging within the same detail view keeps the list as the preceding entry.
      update({ taskId: id }, true, savedOrigin());
      return;
    }
    origin.current = { id, scrollY: window.scrollY };
    intent.current = 'forward';
    update({ taskId: id }, false, origin.current);
  }

  function back() {
    if (!mobile()) {
      update({ taskId: null });
      return;
    }
    if (intent.current === 'back') return;
    intent.current = 'back';
    if (savedOrigin()) window.history.back();
    else update({ taskId: null }, true);
  }

  useLayoutEffect(() => {
    const prior = previous.current;
    previous.current = taskId;
    const direction = intent.current;
    intent.current = null;
    if (!mobile()) return;
    if (taskId) origin.current = savedOrigin();
    if (Boolean(prior) === Boolean(taskId)) return;

    const surface = taskId ? reader.current : sidebar.current;
    if (!surface) return;
    if (taskId) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      surface.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    } else {
      const source = origin.current;
      const row = Array.from(surface.querySelectorAll<HTMLButtonElement>('[data-bank-task]'))
        .find(button => button.dataset.bankTask === (source?.id ?? prior));
      if (row && source) window.scrollTo({ top: source.scrollY, behavior: 'instant' });
      else if (row) row.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      (row ?? surface.querySelector<HTMLElement>('h1'))?.focus({ preventScroll: true });
      origin.current = null;
    }
    if (!direction || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const offset = direction === 'forward' ? 12 : -12;
    const animation = surface.animate?.([{ transform: `translateX(${offset}px)` }, { transform: 'none' }], { duration: 140, easing: 'ease-out' });
    return () => animation?.cancel();
  }, [taskId]);

  return { sidebar, reader, select, back, isMobile };
}
