"use client";

import { useRef, useState } from 'react';
import Image from 'next/image';
import styles from './assessment-content.module.css';

export default function AssessmentImage({ src, alt, onEnlarge }: { src: string; alt: string; onEnlarge?: (image: HTMLImageElement) => void }) {
  const [failed, setFailed] = useState(false);
  const image = useRef<HTMLImageElement>(null);
  if (failed) return <span className={styles.imageError} role="alert"><span>Не удалось загрузить рисунок «{alt || 'Без подписи'}».</span><button className={styles.textButton} onClick={() => setFailed(false)} aria-label="Повторить загрузку рисунка">Повторить</button></span>;
  const picture = <Image ref={image} src={src} alt={alt} unoptimized crossOrigin="use-credentials" width={1200} height={800} className={styles.taskImage} onLoad={onEnlarge ? event => { void event.currentTarget.decode?.().catch(() => {}); } : undefined} onError={() => setFailed(true)} />;
  if (!onEnlarge) return picture;
  return <button type="button" className={styles.enlargeImage} aria-haspopup="dialog"
    aria-label={alt ? `Увеличить рисунок: ${alt}` : 'Увеличить рисунок'}
    onClick={() => { if (image.current?.naturalWidth) onEnlarge(image.current); }}>{picture}</button>;
}
