"use client";

import * as Lightbox from '@ramka/react/lightbox';
import Image from 'next/image';
import { useRef, useState, type ReactNode } from 'react';
import type { SolutionAnswer } from '@continuum/shared';
import SolutionPhotoViewer, { type PhotoSize } from './SolutionPhotoViewer';
import { solutionPhotoUrl } from './solution-photo-url';
import styles from './solution-photos.module.css';

type Props = {
  photos: SolutionAnswer['photos'];
  attachments?: boolean;
  actions?: (id: string, index: number) => ReactNode;
};
const previewLimit = 4;

export default function SolutionPhotoList({ photos, actions, attachments = false }: Props) {
  const [sizes, setSizes] = useState<Record<string, PhotoSize>>({});
  const [parentDialog, setParentDialog] = useState<HTMLElement | null>(null);
  const origin = useRef<{ button: HTMLElement; x: number; y: number } | null>(null);
  const previews = attachments ? photos.slice(0, previewLimit) : photos;

  function remember(button: HTMLElement) {
    origin.current = { button, x: window.scrollX, y: window.scrollY };
    setParentDialog(button.closest<HTMLElement>('[role="dialog"], dialog[open]'));
  }

  function restoreFocus(open: boolean) {
    const saved = origin.current;
    if (open || !saved) return;
    requestAnimationFrame(() => {
      if (origin.current !== saved || !saved.button.isConnected || document.querySelector('[data-ramka-content][data-open]')) return;
      saved.button.focus({ preventScroll: true });
      if (window.scrollY !== saved.y || window.scrollX !== saved.x) {
        window.scrollTo({ left: saved.x, top: saved.y, behavior: 'instant' });
      }
    });
  }

  function measure(url: string, image: HTMLImageElement) {
    const { naturalWidth: width, naturalHeight: height } = image;
    if (width && height) setSizes(previous =>
      previous[url]?.width === width && previous[url]?.height === height ? previous : { ...previous, [url]: { width, height } });
  }

  if (!photos.length) return null;
  return <Lightbox.Root itemIds={photos.map(photo => photo.id)} awaitImageDecode={false} morphTo="origin" onOpenChangeComplete={restoreFocus}>
    <ol className={attachments ? styles.attachments : styles.photos} data-editable={actions ? true : undefined} aria-label="Фотографии решения">
      {previews.map((item, index) => {
        const badge = attachments && index === previewLimit - 1 && photos.length > previewLimit ? `+${photos.length - previewLimit}` : '';
        return <li key={item.id}>
          <Lightbox.Trigger itemId={item.id} className={attachments ? styles.attachment : styles.thumbnail}
            onClickCapture={event => remember(event.currentTarget)}
            aria-label={attachments ? `Открыть фото вашего решения, ${index + 1} из ${photos.length}${badge ? `, ${badge} фото` : ''}` : `Открыть фото ${index + 1}`}>
            {({ imageRef, morphRef }) => <>
              <Image ref={node => { imageRef(node); morphRef(node); }} src={solutionPhotoUrl(item.url)}
                crossOrigin="use-credentials" unoptimized width={240} height={180}
                alt={attachments ? '' : `Фото решения ${index + 1}`} onLoad={event => measure(item.url, event.currentTarget)} />
              {badge && <span className={styles.more} aria-hidden="true">{badge}</span>}
            </>}
          </Lightbox.Trigger>
          {!attachments && actions && <div className={styles.photoActions}>{actions(item.id, index)}</div>}
        </li>;
      })}
    </ol>
    <SolutionPhotoViewer photos={photos} sizes={sizes} measure={measure} parentDialog={parentDialog} />
  </Lightbox.Root>;
}
