"use client";

import * as Dialog from '@radix-ui/react-dialog';
import { SessionDialogPortal } from '@/components/ui/SessionDialogPortal';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import dialog from '@/components/ui/dialog.module.css';
import styles from './student-works.module.css';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: Dialog.DialogContentProps['onCloseAutoFocus'];
  children: ReactNode;
};

function SheetContent({ onOpenChange, onCloseAutoFocus, children }: Omit<Props, 'open'>) {
  const stage = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const scroller = stage.current!;
    const panel = sheet.current!;
    scroller.scrollTop = scroller.scrollHeight - scroller.clientHeight;
    if (scroller.scrollTop <= 1) return;

    function dismissIfHidden() {
      if (scroller.scrollTop <= 1) onOpenChange(false);
    }

    if ('onscrollend' in scroller) {
      scroller.addEventListener('scrollend', dismissIfHidden);
      return () => scroller.removeEventListener('scrollend', dismissIfHidden);
    }

    // Older WebKit reports disappearance via intersection even without scrollend.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio === 0) dismissIfHidden();
    }, { root: stage.current, threshold: [0, 0.005, 1] });
    observer.observe(panel);
    return () => observer.disconnect();
  }, [onOpenChange]);

  return <Dialog.Content ref={stage} className={styles.taskSheetStage} aria-describedby={undefined}
    onOpenAutoFocus={event => { event.preventDefault(); close.current?.focus({ preventScroll: true }); }}
    onCloseAutoFocus={onCloseAutoFocus}
    onClick={event => { if (event.target === event.currentTarget) onOpenChange(false); }}>
    <div aria-hidden="true" className={styles.taskSheetSpace} onClick={() => onOpenChange(false)} />
    <div ref={sheet} className={`${dialog.content} ${styles.taskSheet}`}>
      <Dialog.Title className={dialog.title}>Задания</Dialog.Title>
      <Dialog.Close asChild>
        <button ref={close} className={styles.sheetClose} type="button" aria-label="Закрыть список заданий"><X size={22} aria-hidden="true" /></button>
      </Dialog.Close>
      {children}
    </div>
  </Dialog.Content>;
}

export default function StudentTaskSheet({ open, ...props }: Props) {
  return <Dialog.Root open={open} onOpenChange={props.onOpenChange}>
    <SessionDialogPortal>
      <Dialog.Overlay className={`${dialog.overlay} ${styles.taskSheetOverlay}`} />
      <SheetContent {...props} />
    </SessionDialogPortal>
  </Dialog.Root>;
}
