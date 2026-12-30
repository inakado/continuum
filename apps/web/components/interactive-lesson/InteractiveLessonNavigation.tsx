'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { InteractiveLessonManifest } from '@continuum/shared';
import styles from './interactive-lesson.module.css';

export default function InteractiveLessonNavigation({ manifest, active, onNavigate, disabled }: {
  manifest: InteractiveLessonManifest; active: string; disabled: boolean;
  onNavigate: (id: string) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  function position() {
    if (!trigger.current || !panel.current) return;
    const box = trigger.current.getBoundingClientRect();
    const top = (trigger.current.closest('header')?.getBoundingClientRect().bottom ?? box.bottom) + 8;
    const width = Math.min(320, innerWidth - 32);
    panel.current.style.left = `${Math.max(16, Math.min(box.left, innerWidth - width - 16))}px`;
    panel.current.style.setProperty('--lesson-menu-top', `${top}px`);
  }
  useEffect(() => {
    let blurTimer = 0;
    const closeFromFrame = () => {
      clearTimeout(blurTimer);
      // Native light-dismiss does not cross the document boundary into an iframe.
      blurTimer = window.setTimeout(() => {
        if (document.activeElement instanceof HTMLIFrameElement && panel.current?.matches(':popover-open')) panel.current.hidePopover();
      }, 0);
    };
    position();
    window.addEventListener('resize', position);
    window.addEventListener('blur', closeFromFrame);
    return () => { clearTimeout(blurTimer); window.removeEventListener('resize', position); window.removeEventListener('blur', closeFromFrame); };
  }, []);
  function toggle() {
    const visible = panel.current?.matches(':popover-open') ?? false;
    setOpen(visible);
    if (visible) {
      position();
      const current = panel.current?.querySelector<HTMLButtonElement>('[aria-current="location"]');
      current?.focus({ preventScroll: true });
      current?.scrollIntoView({ block: 'nearest' });
    }
  }
  function select(sectionId: string) { panel.current?.hidePopover(); onNavigate(sectionId); }
  return <>
    <button type="button" ref={trigger} popoverTarget={id} onClick={position} className={styles.trigger} disabled={disabled} aria-label="Разделы занятия" aria-expanded={open}>Разделы<ChevronDown size={14} aria-hidden="true" /></button>
    <div id={id} ref={panel} popover="auto" onToggle={toggle} className={styles.panel} role="dialog" aria-modal="false" aria-labelledby={`${id}-title`}>
      <p id={`${id}-title`} className={styles.menuTitle}>{manifest.title}</p>
      <nav aria-label="Содержание занятия" className={styles.links}>
        {manifest.sections.map(section => <button type="button" key={section.id} onClick={() => select(section.id)} aria-current={active === section.id ? 'location' : undefined}>{section.title}</button>)}
      </nav>
    </div>
  </>;
}
