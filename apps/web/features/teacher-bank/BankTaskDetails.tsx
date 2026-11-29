"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import styles from './bank-workspace.module.css';

export default function BankTaskDetails({ answer, metadata, hasSolution }: { answer: ReactNode; metadata: ReactNode; hasSolution: boolean }) {
  const [open, setOpen] = useState<'answer' | 'metadata' | null>(null);
  const [visited, setVisited] = useState({ answer: false, metadata: false });
  function toggle(key: 'answer' | 'metadata') {
    if (!visited[key]) setVisited(previous => ({ ...previous, [key]: true }));
    setOpen(previous => previous === key ? null : key);
  }
  const id = useId();
  const actions = useRef<HTMLDivElement>(null);
  const activeContent = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const controls = actions.current;
    const reader = controls?.closest<HTMLElement>('[data-bank-reader]');
    const panel = document.getElementById(`${id}-${open}`);
    const content = activeContent.current;
    if (!open || !controls || !reader || !panel || !content) return;
    // Follow the expanding panel only when its first lines fall below the reader.
    const overflow = () => controls.getBoundingClientRect().bottom
      + Math.min(content.getBoundingClientRect().height, 144) - reader.getBoundingClientRect().bottom;
    if (overflow() < 1) return;
    const reveal = () => {
      const distance = overflow();
      if (distance >= 1) reader.scrollTop += distance;
    };
    reveal();
    if (typeof ResizeObserver === 'undefined' || overflow() < 1) return;
    const observer = new ResizeObserver(() => {
      reveal();
      if (overflow() < 1) observer.disconnect();
    });
    observer.observe(panel);
    // Stop tracking at the end even if another CSS constraint limited the scroll.
    const stop = () => observer.disconnect();
    panel.addEventListener('transitionend', stop, { once: true });
    return () => {
      stop();
      panel.removeEventListener('transitionend', stop);
    };
  }, [id, open]);
  const sections = [
    ...(answer ? [{ key: 'answer' as const, label: hasSolution ? 'Ответ и решение' : 'Ответ', content: answer }] : []),
    { key: 'metadata' as const, label: 'Метаданные', content: metadata },
  ];
  return <section className={styles.taskDetails} aria-label="Ответ и информация о задаче">
    <div ref={actions} className={styles.detailActions}>{sections.map(({ key, label }) => <button key={key} type="button" id={`${id}-${key}-button`} aria-expanded={open === key} aria-controls={`${id}-${key}`} onClick={() => toggle(key)}>{label}<ChevronDown size={14} aria-hidden="true" /></button>)}</div>
    {sections.map(({ key, content }) => <div key={key} className={styles.detailPanel} id={`${id}-${key}`} role="region" aria-labelledby={`${id}-${key}-button`} inert={open !== key} aria-hidden={open !== key} data-open={open === key}>
      <div className={styles.detailClip}>{visited[key] && <div ref={open === key ? activeContent : undefined} className={styles.detailContent}>{content}</div>}</div>
    </div>)}
  </section>;
}
