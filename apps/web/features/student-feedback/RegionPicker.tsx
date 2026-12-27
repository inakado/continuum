"use client";
import { useId, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { Region } from './capture';
import styles from './student-feedback.module.css';

type Point = { x: number; y: number };
const directions = new Map<string, Point>([
  ['ArrowUp', { x: 0, y: -1 }], ['ArrowDown', { x: 0, y: 1 }],
  ['ArrowLeft', { x: -1, y: 0 }], ['ArrowRight', { x: 1, y: 0 }],
]);
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const position = (p: Point) => ({ left: p.x * 100 + '%', top: p.y * 100 + '%' });
function point(event: PointerEvent<HTMLButtonElement>): Point {
  const box = event.currentTarget.getBoundingClientRect();
  return { x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) };
}
function rectangle(a: Point, b: Point): Region {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}
function largeEnough(region: Region, plane: HTMLButtonElement) {
  const box = plane.getBoundingClientRect();
  return region.width * box.width >= 8 && region.height * box.height >= 8;
}

export default function RegionPicker({ canvas, choose, cancel }: { canvas: HTMLCanvasElement; choose: (region: Region) => void; cancel: () => void }) {
  const preview = useMemo(() => canvas.toDataURL(), [canvas]);
  const help = useId();
  const start = useRef<Point | null>(null);
  const [corner, setCorner] = useState<Point>();
  const [cursor, setCursor] = useState({ x: 0.5, y: 0.5 });
  const [drag, setDrag] = useState<Region>();
  const selection = drag ?? (corner && rectangle(corner, cursor));

  function selectCorner(next: Point, plane: HTMLButtonElement) {
    const area = corner && rectangle(corner, next);
    if (area && largeEnough(area, plane)) choose(area);
    else { setCursor(next); setCorner(next); }
  }
  function endDrag(e: PointerEvent<HTMLButtonElement>) {
    if (!start.current || !e.isPrimary) return;
    const next = point(e);
    const area = rectangle(start.current, next);
    start.current = null;
    setDrag(undefined);
    if (largeEnough(area, e.currentTarget)) choose(area);
    else selectCorner(next, e.currentTarget);
  }
  return <>
    <button type="button" className={styles.plane} aria-label="Область снимка" aria-describedby={help}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        start.current = point(e); e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        if (!e.isPrimary) return;
        if (start.current) setDrag(rectangle(start.current, point(e)));
        else if (corner) setCursor(point(e));
      }}
      onPointerCancel={() => { start.current = null; setDrag(undefined); setCorner(undefined); }}
      onPointerUp={endDrag}
      onClick={e => { if (e.detail === 0) selectCorner(cursor, e.currentTarget); }}
      onKeyDown={e => {
        const direction = directions.get(e.key);
        if (!direction) return;
        e.preventDefault();
        const step = e.shiftKey ? 0.1 : 0.025;
        setCursor(p => ({ x: clamp(p.x + direction.x * step), y: clamp(p.y + direction.y * step) }));
      }}>
      <img src={preview} alt="" draggable={false} />
      {selection && <span className={styles.rect} style={{ ...position(selection), width: selection.width * 100 + '%', height: selection.height * 100 + '%' }} />}
      {corner && <span className={styles.corner} style={position(corner)} />}
      <span className={styles.cursor} style={position(cursor)} />
    </button>
    <div className={styles.instructions}>
      <strong id={help}>{corner ? 'Укажите второй угол' : 'Обведите фрагмент или укажите два угла'}
        <span className={styles.keys}>Стрелки перемещают курсор, Enter выбирает угол</span>
      </strong>
      <span className={styles.srOnly} role="status">{corner ? 'Первый угол выбран. ' : ''}По горизонтали {Math.round(cursor.x * 100)}%, по вертикали {Math.round(cursor.y * 100)}%</span>
      <div><button type="button" onClick={() => choose({ x: 0, y: 0, width: 1, height: 1 })}>Вся видимая область</button><button type="button" onClick={cancel}>Отмена</button></div>
    </div>
  </>;
}
