"use client";
import { useMemo, useRef, useState, type PointerEvent } from 'react';
import type { Region } from './capture';
import styles from './student-feedback.module.css';

type Point = { x: number; y: number };
function point(event: PointerEvent<HTMLDivElement>): Point {
  const box = event.currentTarget.getBoundingClientRect();
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  return { x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) };
}
function rectangle(a: Point, b: Point): Region {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}
export default function RegionPicker({ canvas, choose, cancel }: { canvas: HTMLCanvasElement; choose: (region: Region) => void; cancel: () => void }) {
  const preview = useMemo(() => canvas.toDataURL(), [canvas]);
  const start = useRef<Point | null>(null);
  const [selection, setSelection] = useState<Region>();
  return <>
    <div className={styles.plane} aria-label="Область снимка"
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        start.current = point(e); setSelection(undefined); e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => { if (start.current && e.isPrimary) setSelection(rectangle(start.current, point(e))); }}
      onPointerCancel={() => { start.current = null; setSelection(undefined); }}
      onPointerUp={e => {
        if (!start.current || !e.isPrimary) return;
        const r = rectangle(start.current, point(e));
        start.current = null;
        if (r.width * e.currentTarget.clientWidth >= 8 && r.height * e.currentTarget.clientHeight >= 8) choose(r);
        else setSelection(undefined);
      }}>
      <img src={preview} alt="" draggable={false} />
      {selection && <div className={styles.rect} style={{ left: selection.x * 100 + '%', top: selection.y * 100 + '%', width: selection.width * 100 + '%', height: selection.height * 100 + '%' }} />}
    </div>
    <div className={styles.instructions}><strong>Обведите фрагмент страницы</strong>
      <div><button onClick={() => choose({ x: 0, y: 0, width: 1, height: 1 })}>Вся видимая область</button><button onClick={cancel}>Отмена</button></div>
    </div>
  </>;
}
