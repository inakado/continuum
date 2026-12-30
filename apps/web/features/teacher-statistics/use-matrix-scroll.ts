import { useLayoutEffect, useRef } from 'react';

export function useMatrixScroll(visible: boolean, taskId?: string) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const pane = ref.current;
    const table = pane?.querySelector('table');
    if (!visible || !pane || !table) return;
    // После сужения до одного задания прежнее смещение может спрятать его за именами.
    pane.scrollLeft = 0;
    const measure = () => {
      pane.toggleAttribute('data-overflow', pane.scrollWidth > pane.clientWidth + 1);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(pane);
    observer.observe(table);
    return () => observer.disconnect();
  }, [visible, taskId]);
  return ref;
}
