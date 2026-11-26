"use client";

import { useLayoutEffect, useRef, type RefObject } from 'react';

type Anchor = { layer: HTMLElement; target: Element; before: DOMRect };

export function useBankReadingTransition(reader: RefObject<HTMLElement | null>, expanded: boolean) {
  const pending = useRef<Anchor[]>([]);

  // Measure the live position on every press, including part-way through a reversal.
  function capture() {
    pending.current = [];
    if (!reader.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const layer of reader.current.querySelectorAll<HTMLElement>('[data-reading-anchor]')) {
      const target = layer.querySelector(layer.hasAttribute('data-bank-reader') ? 'article' : '[data-reading-target]') ?? layer;
      pending.current.push({ layer, target, before: target.getBoundingClientRect() });
    }
  }

  useLayoutEffect(() => {
    const anchors = pending.current;
    pending.current = [];
    const animations: Animation[] = [];
    for (const { layer, target, before } of anchors) {
      if (!target.isConnected || !layer.animate) continue;
      const after = target.getBoundingClientRect();
      const x = before.left - after.left;
      const y = before.top - after.top;
      if (Math.abs(x) + Math.abs(y) < 1) continue;
      animations.push(layer.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }],
        { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' }));
    }
    return () => animations.forEach(animation => animation.cancel());
  }, [expanded]);

  return capture;
}
