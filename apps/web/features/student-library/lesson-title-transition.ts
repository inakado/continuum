// A route may finish after the reader has moved on. Only match the next title
// for this lesson and discard old geometry instead of delaying navigation.
type TitleOrigin = {
  id: string;
  direction: 'open' | 'return';
  x: number;
  y: number;
  fontSize: number;
  time: number;
};
let origin: TitleOrigin | undefined;
let returningId: string | undefined;
let openingId: string | undefined;
type CatalogPosition = { id: string; url: string; scrollY: number };
let catalogPosition: CatalogPosition | undefined;

function entryPosition(): CatalogPosition | undefined {
  const saved = history.state?.continuumLessonReturn;
  if (saved?.url === location.pathname + location.search && typeof saved.id === 'string' && Number.isFinite(saved.scrollY)) return saved;
}

export function rememberTitle(id: string, direction: TitleOrigin['direction'], title: HTMLElement | null) {
  origin = undefined;
  openingId = direction === 'open' ? id : undefined;
  returningId = direction === 'return' ? id : undefined;
  if (direction === 'open') {
    catalogPosition = { id, url: location.pathname + location.search, scrollY: window.scrollY };
    history.replaceState({ ...history.state, continuumLessonReturn: catalogPosition }, '');
  }
  if (!title || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const { left, top, bottom } = title.getBoundingClientRect();
  if (bottom <= 0 || top >= innerHeight) return;
  origin = { id, direction, x: left, y: top, fontSize: parseFloat(getComputedStyle(title).fontSize), time: performance.now() };
}

export function pendingReturnId() { return returningId ?? entryPosition()?.id; }

export function historyReturnId() {
  return catalogPosition?.url === location.pathname + location.search ? catalogPosition.id : undefined;
}

export function restoreCatalogPosition(id: string, link: HTMLElement) {
  const previous = entryPosition() ?? catalogPosition;
  catalogPosition = undefined;
  returningId = undefined;
  if (previous?.id === id) window.scrollTo({ top: previous.scrollY, behavior: 'instant' });
  const bounds = link.getBoundingClientRect();
  if (previous?.id !== id || bounds.bottom <= 0 || bounds.top >= innerHeight) link.scrollIntoView?.({ block: 'center' });
  link.focus({ preventScroll: true });
}

export function animateTitle(id: string, direction: TitleOrigin['direction'], title: HTMLElement | null) {
  if (direction === 'open' && openingId === id) {
    openingId = undefined;
    const focused = document.activeElement;
    if (focused && focused !== document.body && focused !== document.documentElement && focused !== title) {
      // The reader may already be using a navigation control while the lesson loads.
      origin = undefined;
      return;
    }
    title?.focus({ preventScroll: true });
  }
  const from = origin;
  origin = undefined;
  if (!title || !from || from.id !== id || from.direction !== direction || !title.animate ||
      performance.now() - from.time > 450 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const box = title.getBoundingClientRect();
  const dx = from.x - box.left;
  const dy = from.y - box.top;
  if (Math.abs(dy) > innerHeight * 0.85 || Math.abs(dx) > innerWidth * 0.85) return;
  const scale = from.fontSize / parseFloat(getComputedStyle(title).fontSize);
  title.animate([
    { transformOrigin: 'top left', transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
    { transformOrigin: 'top left', transform: 'none' },
  ], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
