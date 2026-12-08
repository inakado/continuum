"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Group, Panel, Separator, usePanelRef } from 'react-resizable-panels';
import styles from './bank-split-view.module.css';

type Size = 'compact' | 'standard' | 'wide';
type Geometry = { available: number; compact: number; standard: number; wide: number };

function readSize(key: string): Size {
  try {
    const value = localStorage.getItem(key);
    if (value === 'compact' || value === 'wide') return value;
  } catch { /* Storage may be unavailable in a restricted browser. */ }
  return 'standard';
}

export default function BankSplitView({ scope, expanded = false, list, children }: {
  scope: 'bank' | 'picker'; expanded?: boolean; list: ReactNode; children: ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const panel = usePanelRef();
  const key = 'continuum.teacher.' + scope + '.list-width';
  const preference = useRef<Size>('standard');
  const [geometry, setGeometry] = useState<Geometry | null>(null);

  useLayoutEffect(() => {
    const container = frame.current!.parentElement!;
    preference.current = readSize(key);
    const mobile = window.matchMedia('(max-width: 800px)');
    function measure() {
      const css = getComputedStyle(container);
      // Read the existing desktop grid: it owns the default width and the gutter at each breakpoint.
      const standard = parseFloat(css.gridTemplateColumns);
      const available = container.clientWidth - parseFloat(css.columnGap);
      const compact = Math.min(280, standard - 40);
      const wide = Math.min(440, available - 416);
      if (mobile.matches || !Number.isFinite(standard + wide) || wide <= compact) {
        setGeometry(null);
      } else {
        setGeometry({ available, compact, standard: Math.min(standard, wide), wide });
      }
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    mobile.addEventListener('change', measure);
    return () => { observer.disconnect(); mobile.removeEventListener('change', measure); };
  }, [key]);

  const target = geometry?.[preference.current];
  // Restore the chosen preset when the viewport changes. No width is written during a drag.
  useLayoutEffect(() => {
    if (target === undefined) return;
    // The group processes its own ResizeObserver before the next frame.
    const frameId = requestAnimationFrame(() => {
      if (panel.current && Math.abs(panel.current.getSize().inPixels - target) > 1) panel.current.resize(target);
    });
    return () => cancelAnimationFrame(frameId);
  }, [geometry, panel, target]);

  function persist(size: Size) {
    preference.current = size;
    try { localStorage.setItem(key, size); } catch { /* The choice still works for this visit. */ }
  }
  function reset() {
    if (!geometry) return;
    persist('standard');
    panel.current?.resize(geometry.standard);
  }

  return <div ref={frame} className={styles.frame}>{geometry ? <Group className={styles.group}
    data-reader-only={expanded || undefined} data-settle-math="" orientation="horizontal" snapBehavior="on-release" disabled={expanded}
    onLayoutChanged={(layout, meta) => {
      if (!meta.isUserInteraction) return;
      const width = layout[scope + '-list'] * geometry.available / 100;
      const sizes: Size[] = ['standard', 'compact', 'wide'];
      persist(sizes.reduce((best, size) => Math.abs(width - geometry[size]) < Math.abs(width - geometry[best]) ? size : best));
    }}>
    <Panel id={scope + '-list'} className={styles.content} panelRef={panel} minSize={geometry.compact}
      maxSize={geometry.wide} defaultSize={target} snapSizes={[geometry.compact, geometry.standard, geometry.wide]}
      groupResizeBehavior="preserve-pixel-size">{list}</Panel>
    <Separator className={styles.divider} disabled={expanded} disableDoubleClick onDoubleClick={reset}
      aria-label="Ширина списка заданий" aria-keyshortcuts="ArrowLeft ArrowRight Enter" title="Потяните для изменения ширины. Двойной щелчок — исходный размер."
      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); reset(); } }} />
    <Panel id={scope + '-reader'} className={styles.content} minSize={416}>{children}</Panel>
  </Group> : <>{list}{children}</>}</div>;
}
