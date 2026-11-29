"use client";

import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import styles from './bank-figure-dialog.module.css';

function visibleSource(source: HTMLImageElement) {
  if (!source.isConnected) return null;
  const box = source.getBoundingClientRect();
  if (!box.width || !box.height || box.top < 0 || box.left < 0 || box.bottom > window.innerHeight || box.right > window.innerWidth) return null;
  const reader = source.closest('[role="region"]')?.getBoundingClientRect();
  if (reader && (box.top < reader.top || box.bottom > reader.bottom)) return null;
  return box;
}

function fitTo(source: DOMRect, target: DOMRect) {
  return `translate(${source.left - target.left}px, ${source.top - target.top}px) scale(${source.width / target.width})`;
}

export default function BankFigureDialog({ source, onClose }: { source: HTMLImageElement; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const animation = useRef<Animation | null>(null);
  const closing = useRef(false);

  useLayoutEffect(() => {
    const modal = dialog.current;
    const image = picture.current;
    if (!modal || !image) return;
    modal.showModal();
    source.dataset.enlarged = "true";
    const from = visibleSource(source);
    const to = image.getBoundingClientRect();
    if (from && to.width && !matchMedia('(prefers-reduced-motion: reduce)').matches && image.animate) {
      animation.current = image.animate([{ transform: fitTo(from, to) }, { transform: 'none' }], { duration: 210, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
    return () => {
      animation.current?.cancel();
      delete source.dataset.enlarged;
      modal.close();
      if (closing.current && source.isConnected) source.closest('button')?.focus({ preventScroll: true });
    };
  }, [source]);

  function close() {
    const image = picture.current;
    if (!image || closing.current) return;
    closing.current = true;
    dialog.current?.setAttribute("data-closing", "");
    const current = image.getBoundingClientRect();
    animation.current?.cancel();
    const full = image.getBoundingClientRect();
    const target = visibleSource(source);
    if (!full.width || !image.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { onClose(); return; }
    const frames = target
      ? [{ transform: fitTo(current, full) }, { transform: fitTo(target, full) }]
      : [{ opacity: 1 }, { opacity: 0 }];
    const transition = image.animate(frames, { duration: 160, easing: 'ease-out', fill: 'forwards' });
    animation.current = transition;
    transition.onfinish = onClose;
  }

  return createPortal(<dialog ref={dialog} className={styles.dialog} aria-label={source.alt || 'Увеличенный рисунок'}
    onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <button type="button" autoFocus className={styles.close} aria-label="Закрыть рисунок" onClick={close}><X size={20} /></button>
    {/* The signed image URL must use the same credential mode as its thumbnail. */}
    <img ref={picture} className={styles.figure} src={source.currentSrc || source.src} alt={source.alt} decoding="async" crossOrigin="use-credentials"
      width={source.naturalWidth} height={source.naturalHeight}
      style={{ '--figure-ratio': source.naturalWidth / source.naturalHeight, '--figure-width': source.naturalWidth + 'px' } as CSSProperties} />
  </dialog>, document.body);
}
