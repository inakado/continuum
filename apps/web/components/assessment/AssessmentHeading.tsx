"use client";

import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ChevronDown } from 'lucide-react';
import styles from './assessment-heading.module.css';

type Props = {
  title: string;
  id?: string;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  as?: 'h1' | 'h2' | 'h3' | 'span';
  className?: string;
};

export default function AssessmentHeading({ title, id, headingRef, as: Heading = 'h2', className }: Props) {
  const labelId = useId();
  const label = useRef<HTMLSpanElement>(null);
  const measure = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  const [openedTitle, setOpenedTitle] = useState<string>();
  const open = clipped && openedTitle === title;

  useLayoutEffect(() => {
    const text = label.current;
    const natural = measure.current;
    if (!text || !natural) return;
    const mobile = window.matchMedia('(max-width: 800px)');
    const update = () => {
      const clipped = mobile.matches && natural.getBoundingClientRect().width > text.clientWidth + 0.5;
      setClipped(clipped);
      if (!clipped) setOpenedTitle(undefined);
    };
    update();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    observer?.observe(text);
    observer?.observe(natural);
    mobile.addEventListener('change', update);
    return () => { observer?.disconnect(); mobile.removeEventListener('change', update); };
  }, [title]);

  return <Heading id={id} ref={headingRef} tabIndex={headingRef ? -1 : undefined} aria-label={title}
    className={[styles.heading, className].filter(Boolean).join(' ')} data-clipped={clipped || undefined} data-open={open || undefined}>
    <span ref={label} id={labelId} className={styles.label}>{title}</span>
    <span aria-hidden="true" className={styles.measureClip}><span ref={measure} className={styles.measure} data-title={title} /></span>
    {clipped && <button type="button" data-heading-disclosure className={styles.toggle} aria-controls={labelId} aria-expanded={open}
      aria-label={open ? 'Свернуть название' : 'Показать полное название'} onClick={() => setOpenedTitle(open ? undefined : title)}
      onKeyDown={event => { if (event.key === 'Escape' && open) { event.stopPropagation(); setOpenedTitle(undefined); } }}>
      <ChevronDown size={16} aria-hidden="true" />
    </button>}
  </Heading>;
}
