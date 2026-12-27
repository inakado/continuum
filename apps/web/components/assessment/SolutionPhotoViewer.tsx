"use client";

import { SessionPortal } from '@/components/ui/SessionPortal';
import * as Lightbox from '@ramka/react/lightbox';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { SolutionAnswer } from '@continuum/shared';
import { solutionPhotoUrl } from './solution-photo-url';
import styles from './solution-photos.module.css';

export type PhotoSize = { width: number; height: number };
type Photo = SolutionAnswer['photos'][number];
type Props = {
  photos: Photo[];
  sizes: Record<string, PhotoSize>;
  measure: (url: string, image: HTMLImageElement) => void;
  parentDialog: HTMLElement | null;
};

function PhotoSlide({ photo, index, size, measure }: {
  photo: Photo; index: number; size?: PhotoSize; measure: Props['measure'];
}) {
  const [failed, setFailed] = useState(false);
  return <Lightbox.Slide className={styles.slide}>
    <Lightbox.Item itemId={photo.id} index={index} aria-label={`Лист ${index + 1}`} aria-roledescription="слайд">
      {failed ? <p role="status">Не удалось открыть фото.</p> : <Lightbox.Zoom maxZoom={4}>
        <Lightbox.Media width={size?.width} height={size?.height}>
          {/* This image must share the authenticated thumbnail's credential mode. */}
          <img src={solutionPhotoUrl(photo.url)} alt={`Фото решения ${index + 1}`} crossOrigin="use-credentials" draggable={false}
            onLoad={event => measure(photo.url, event.currentTarget)} onError={() => setFailed(true)} />
        </Lightbox.Media>
      </Lightbox.Zoom>}
    </Lightbox.Item>
  </Lightbox.Slide>;
}

function ViewerControls({ multiple, nested }: { multiple: boolean; nested: boolean }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!nested) return;
    // Radix listens on document capture. Let Escape dismiss the photo before the containing dialog.
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      close.current?.click();
    }
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [nested]);

  return <header className={styles.galleryBar}>
    {multiple && <Lightbox.Counter className={styles.count} aria-live="polite" />}
    <div className={styles.controls}>
      <Lightbox.ZoomOut aria-label="Уменьшить"><ZoomOut aria-hidden="true" /></Lightbox.ZoomOut>
      <Lightbox.ZoomIn aria-label="Увеличить"><ZoomIn aria-hidden="true" /></Lightbox.ZoomIn>
      <Lightbox.Close ref={close} aria-label="Закрыть"><X aria-hidden="true" /></Lightbox.Close>
    </div>
  </header>;
}

export default function SolutionPhotoViewer({ photos, sizes, measure, parentDialog }: Props) {
  const multiple = photos.length > 1;
  return <SessionPortal><Lightbox.Portal container={parentDialog ?? undefined}>
    <Lightbox.Backdrop className={styles.galleryBackdrop} />
    <Lightbox.Content className={styles.gallery} aria-label="Фотографии решения">
      <ViewerControls multiple={multiple} nested={Boolean(parentDialog)} />
      <Lightbox.Stage className={styles.stage}>
        <Lightbox.Slides className={styles.slides} tabIndex={multiple ? 0 : undefined} preload={1} aria-label="Фотографии" aria-roledescription="карусель">
          {photos.map((photo, index) => <PhotoSlide key={photo.id + photo.url} photo={photo} index={index} size={sizes[photo.url]} measure={measure} />)}
        </Lightbox.Slides>
      </Lightbox.Stage>
      {multiple && <nav className={styles.pageControls} aria-label="Листы решения">
        <Lightbox.Previous aria-label="Предыдущее фото"><ChevronLeft aria-hidden="true" /></Lightbox.Previous>
        <Lightbox.Next aria-label="Следующее фото"><ChevronRight aria-hidden="true" /></Lightbox.Next>
      </nav>}
    </Lightbox.Content>
  </Lightbox.Portal></SessionPortal>;
}
