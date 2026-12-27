import { useLayoutEffect, useRef } from 'react';

export function useMatrixScroll(visible: boolean, taskId?: string) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const pane = ref.current;
    const table = pane?.querySelector('table');
    if (!visible || !pane || !table) return;
    // После сужения до одного задания прежнее смещение может спрятать его за именами.
    pane.scrollLeft = 0;
    const updateEdges = () => {
      const { scrollWidth, clientWidth, scrollLeft } = pane;
      pane.toggleAttribute('data-left', scrollLeft > 1);
      pane.toggleAttribute('data-right', scrollWidth - clientWidth - scrollLeft > 1);
    };
    updateEdges();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateEdges) : null;
    observer?.observe(pane);
    observer?.observe(table);
    pane.addEventListener('scroll', updateEdges, { passive: true });
    return () => {
      observer?.disconnect();
      pane.removeEventListener('scroll', updateEdges);
    };
  }, [visible, taskId]);
  return ref;
}
