"use client";
import { useRef, useState, type ReactNode } from 'react';
import Image from 'next/image';
import type { SolutionAnswer } from '@continuum/shared';
import SolutionPhotoViewer from './SolutionPhotoViewer';
import styles from './solution-photos.module.css';

import { solutionPhotoUrl } from './solution-photo-url';

const previewLimit = 4;

export default function SolutionPhotoList({ photos, actions, attachments = false }: { attachments?: boolean; photos: SolutionAnswer['photos']; actions?: (id: string, index: number) => ReactNode }) {
  const [opened, setOpened] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const close = () => { setOpened(null); requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true })); };
  const index = photos.findIndex(item => item.id === opened);
  const previews = attachments ? photos.slice(0, previewLimit) : photos;
  return <>
    {photos.length > 0 && <ol className={attachments ? styles.attachments : styles.photos} aria-label="Фотографии решения">{previews.map((item, index) => <li key={item.id}>
      <button type="button" className={attachments ? styles.attachment : styles.thumbnail} onClick={(event) => { trigger.current = event.currentTarget; setOpened(item.id); }}
        aria-label={attachments ? `Открыть фото вашего решения, ${index + 1} из ${photos.length}` : `Открыть фото ${index + 1}`}>
        <Image src={solutionPhotoUrl(item.url)} crossOrigin="use-credentials" unoptimized width={240} height={180} alt={attachments ? '' : `Фото решения ${index + 1}`} />
        {attachments && index === previewLimit - 1 && photos.length > previewLimit && <span className={styles.more} aria-hidden="true">+{photos.length - previewLimit}</span>}
      </button>
      {!attachments && <div className={styles.caption}><span>Фото {index + 1}</span>{actions?.(item.id, index)}</div>}
    </li>)}</ol>}
    {index >= 0 && <SolutionPhotoViewer photos={photos} index={index} close={close} select={setOpened}
      portalRoot={trigger.current?.closest<HTMLElement>('[role="dialog"], dialog[open]') ?? undefined} />}
  </>;
}
