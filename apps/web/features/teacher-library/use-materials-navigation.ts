"use client";

import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { GradeBandSchema } from '@continuum/shared';
import { z } from 'zod';

const mobileWidth = '(max-width: 900px)';
const isMobile = () => window.matchMedia(mobileWidth).matches;
function subscribeWidth(listener: () => void) {
  const media = window.matchMedia(mobileWidth);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

const locationSchema = z.object({
  grade: GradeBandSchema, section: z.string().nullable(), lesson: z.string().nullable(),
  detail: z.boolean(), scrollY: z.number().nonnegative(),
});
type CatalogLocation = z.infer<typeof locationSchema>;
const initial: CatalogLocation = { grade: 'grade_10_11', section: null, lesson: null, detail: false, scrollY: 0 };

function readLocation(): CatalogLocation {
  if (typeof window === 'undefined') return initial;
  const saved = locationSchema.safeParse(window.history.state?.libraryLocation);
  return saved.success ? saved.data : initial;
}

export function useMaterialsNavigation(catalogReady: boolean) {
  const mobile = useSyncExternalStore(subscribeWidth, isMobile, () => false);
  const [current, setCurrent] = useState(readLocation);
  const catalog = useRef<HTMLDivElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const restoreRow = useRef(!current.detail && Boolean(current.lesson));
  const goingBack = useRef(false);

  useLayoutEffect(() => {
    function restore() {
      const saved = readLocation();
      goingBack.current = false;
      restoreRow.current = !saved.detail && Boolean(saved.lesson);
      setCurrent(saved);
    }
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  const detail = mobile && current.detail;
  useLayoutEffect(() => {
    if (detail) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      backButton.current?.focus({ preventScroll: true });
    } else if (mobile && catalogReady && restoreRow.current) {
      restoreRow.current = false;
      const row = Array.from(catalog.current?.querySelectorAll<HTMLButtonElement>('[data-lesson-id]') ?? [])
        .find(button => button.dataset.lessonId === current.lesson);
      window.scrollTo({ top: current.scrollY, behavior: 'instant' });
      const target = row ?? catalog.current?.querySelector('h1');
      target?.focus({ preventScroll: true });
      if (target) {
        const box = target.getBoundingClientRect();
        const top = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
        if (box.top < top || box.bottom > window.innerHeight) {
          target.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
        }
      }
    }
  }, [detail, current, mobile, catalogReady]);

  function update(patch: Partial<Pick<CatalogLocation, 'grade' | 'section' | 'lesson'>>) {
    const next = { ...current, ...patch, detail: false, scrollY: window.scrollY };
    window.history.replaceState({ libraryLocation: next }, '');
    setCurrent(next);
  }

  function select(section: string, lesson: string) {
    if (!isMobile()) { update({ section, lesson }); return; }
    const origin = { ...current, section, lesson, detail: false, scrollY: window.scrollY };
    const next = { ...origin, detail: true };
    window.history.replaceState({ libraryLocation: origin }, '');
    window.history.pushState({ libraryLocation: next }, '');
    setCurrent(next);
  }

  const back = useCallback(() => {
    if (goingBack.current) return;
    goingBack.current = true;
    window.history.back();
  }, []);
  return { current, mobile, detail, catalog, backButton, select, update, back };
}
