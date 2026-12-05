"use client";

import Image from 'next/image';
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { SolutionAnswer } from '@continuum/shared';
import { solutionPhotoUrl } from './solution-photo-url';
import styles from './solution-photos.module.css';

type Point = { x: number; y: number };
type View = Point & { scale: number };
const initial: View = { scale: 1, x: 0, y: 0 };
const limit = (n: number, bound: number) => Math.min(bound, Math.max(-bound, n));
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

type Props = {
  photo: SolutionAnswer['photos'][number];
  position: number;
  move: (step: number) => void;
  children: (controls: { scale: number; zoom: (scale: number) => void }) => ReactNode;
};

export default function ZoomableSolutionPhoto({ photo, position, move, children }: Props) {
  const [view, setView] = useState(initial);
  const [failed, setFailed] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const current = useRef(initial);
  const pointers = useRef(new Map<number, Point>());
  const start = useRef({ points: [] as Point[], view: initial, pinched: false });
  const lastTap = useRef<{ time: number; point: Point } | null>(null);
  function apply(scale: number, x: number, y: number) {
    const box = stage.current, img = image.current;
    if (!box || !img?.naturalWidth) return;
    const fit = Math.min(box.clientWidth / img.naturalWidth, box.clientHeight / img.naturalHeight);
    const span = (size: number, viewport: number) => Math.max(0, (size * fit * scale - viewport) / 2);
    current.current = { scale, x: limit(x, span(img.naturalWidth, box.clientWidth)), y: limit(y, span(img.naturalHeight, box.clientHeight)) };
    setView(current.current);
  }
  function zoom(scale: number, from: Point = { x: 0, y: 0 }, to = from, base = current.current) {
    const factor = scale / base.scale;
    apply(scale, to.x - (from.x - base.x) * factor, to.y - (from.y - base.y) * factor);
  }
  function point(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - box.left - box.width / 2, y: event.clientY - box.top - box.height / 2 };
  }
  function begin(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || pointers.current.size >= 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, point(event));
    const points = Array.from(pointers.current.values());
    start.current = { points, view: current.current, pinched: points.length > 1 };
  }
  function drag(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, point(event));
    const [a, b] = pointers.current.values(), base = start.current;
    const [first, second] = base.points;
    if (b && second) {
      const scale = Math.min(4, Math.max(1, base.view.scale * distance(a, b) / Math.max(1, distance(first, second))));
      zoom(scale, midpoint(first, second), midpoint(a, b), base.view);
    } else if (base.view.scale > 1) {
      apply(base.view.scale, base.view.x + a.x - first.x, base.view.y + a.y - first.y);
    }
  }
  function finish(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    const base = start.current;
    if (pointers.current.size) {
      start.current = { points: Array.from(pointers.current.values()), view: current.current, pinched: true };
      return;
    }
    if (base.pinched || event.type === 'pointercancel') { lastTap.current = null; return; }
    const end = point(event), first = base.points[0], dx = end.x - first.x;
    if (base.view.scale === 1 && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(end.y - first.y) * 1.4) {
      lastTap.current = null;
      move(dx < 0 ? 1 : -1);
    } else if (distance(first, end) < 8) {
      const previous = lastTap.current;
      if (previous && event.timeStamp - previous.time < 350 && distance(previous.point, end) < 28) {
        zoom(current.current.scale > 1 ? 1 : 2, end);
        lastTap.current = null;
      } else lastTap.current = { time: event.timeStamp, point: end };
    }
  }
  return <>
    {children({ scale: view.scale, zoom })}
    <div className={styles.stage} ref={stage} tabIndex={view.scale > 1 ? 0 : undefined}
      aria-label={view.scale > 1 ? 'Увеличенное фото. Клавиши со стрелками перемещают изображение.' : undefined}
      role={view.scale > 1 ? 'group' : undefined}
      onKeyDown={(event) => {
        const directions: Record<string, Point> = { ArrowLeft: { x: 64, y: 0 }, ArrowRight: { x: -64, y: 0 }, ArrowUp: { x: 0, y: 64 }, ArrowDown: { x: 0, y: -64 } };
        const delta = directions[event.key];
        if (!delta || view.scale <= 1) return;
        event.preventDefault();
        event.stopPropagation();
        apply(view.scale, view.x + delta.x, view.y + delta.y);
      }}
      onPointerDown={begin} onPointerMove={drag} onPointerUp={finish} onPointerCancel={finish}
      style={{ cursor: view.scale > 1 ? 'grab' : 'zoom-in' }}>
      {failed ? <p role="status">Не удалось открыть фото.</p> :
        <Image ref={image} src={solutionPhotoUrl(photo.url)} alt={`Фото решения ${position}`} crossOrigin="use-credentials"
          unoptimized loading="eager" width={1200} height={1600} draggable={false} onError={() => setFailed(true)}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }} />}
    </div>
  </>;
}
