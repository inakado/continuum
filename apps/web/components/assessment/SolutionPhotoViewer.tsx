"use client";

import * as Dialog from '@radix-ui/react-dialog';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { SolutionAnswer } from '@continuum/shared';
import ZoomableSolutionPhoto from './ZoomableSolutionPhoto';
import styles from './solution-photos.module.css';

type Props = {
  photos: SolutionAnswer['photos'];
  index: number;
  close: () => void;
  select: (id: string) => void;
  portalRoot?: HTMLElement;
};

export default function SolutionPhotoViewer({ photos, index, close, select, portalRoot }: Props) {
  const multiple = photos.length > 1;
  const move = (step: number) => {
    const next = photos[index + step];
    if (next) select(next.id);
  };
  return <Dialog.Root open onOpenChange={(open) => { if (!open) close(); }}>
    <Dialog.Portal container={portalRoot}>
      <Dialog.Overlay className={styles.galleryBackdrop} />
      <Dialog.Content className={styles.gallery} aria-describedby={undefined}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            event.currentTarget.focus();
            move(event.key === 'ArrowLeft' ? -1 : 1);
          }
        }}>
        <Dialog.Title className={styles.visuallyHidden}>Фотографии решения</Dialog.Title>
        <ZoomableSolutionPhoto key={photos[index].id} photo={photos[index]} position={index + 1} move={move}>
          {({ scale, zoom }) => <>
            <header className={styles.galleryBar}>
              {multiple && <span className={styles.count} aria-live="polite">{index + 1} / {photos.length}</span>}
              <div className={styles.controls}>
                <button type="button" aria-label="Уменьшить" disabled={scale <= 1} onClick={() => zoom(1)}><ZoomOut aria-hidden="true" /></button>
                <button type="button" aria-label="Увеличить" disabled={scale >= 4} onClick={() => zoom(Math.min(4, scale * 2))}><ZoomIn aria-hidden="true" /></button>
                <Dialog.Close aria-label="Закрыть"><X aria-hidden="true" /></Dialog.Close>
              </div>
            </header>
          </>}
        </ZoomableSolutionPhoto>
        {multiple && <nav className={styles.pageControls} aria-label="Листы решения">
          <button type="button" aria-label="Предыдущее фото" disabled={index === 0} onClick={() => move(-1)}><ChevronLeft aria-hidden="true" /></button>
          <button type="button" aria-label="Следующее фото" disabled={index === photos.length - 1} onClick={() => move(1)}><ChevronRight aria-hidden="true" /></button>
        </nav>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
