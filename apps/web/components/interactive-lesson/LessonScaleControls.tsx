'use client';

import { useEffect, useState, type Ref } from 'react';
import { Minus, Plus } from 'lucide-react';
import styles from './lesson-scale-controls.module.css';

type Controls = {
  ref?: Ref<HTMLDivElement>;
  scale: number;
  minimum: number;
  disabled?: boolean;
  decrease: () => void;
  reset: () => void;
  increase: () => void;
};

export function LessonScaleControls({ ref, scale, minimum, disabled, decrease, reset, increase }: Controls) {
  return <div ref={ref} className={styles.scale} role="group" aria-label="Масштаб чтения">
    <button type="button" onClick={decrease} disabled={disabled || scale <= minimum} aria-label="Уменьшить масштаб текста" title="Уменьшить текст">
      <Minus size={17} aria-hidden="true" />
    </button>
    <button type="button" onClick={reset} disabled={disabled} className={styles.reset} aria-label={`${scale}% — Сбросить масштаб текста`} title="Сбросить до 100%">
      <span aria-live="polite" aria-atomic="true">{scale}%</span>
    </button>
    <button type="button" onClick={increase} disabled={disabled || scale >= 120} aria-label="Увеличить масштаб текста" title="Увеличить текст">
      <Plus size={17} aria-hidden="true" />
    </button>
  </div>;
}

export function InteractiveLessonScale({ scale, onScale, disabled }: {
  scale: number; onScale: (value: number) => void; disabled: boolean;
}) {
  const [minimum, setMinimum] = useState(80);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const update = () => setMinimum(media.matches ? 90 : 80);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  // The iframe clamps the displayed size but keeps the preferred desktop scale.
  const current = Math.max(minimum, scale);
  return <LessonScaleControls scale={current} minimum={minimum} disabled={disabled}
    decrease={() => onScale(current - 10)} reset={() => onScale(100)} increase={() => onScale(current + 10)} />;
}
