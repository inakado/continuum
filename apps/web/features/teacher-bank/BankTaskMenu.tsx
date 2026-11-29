"use client";

import { FilePenLine, MoreHorizontal, Trash2 } from 'lucide-react';
import type { RefObject } from 'react';
import BloomActionMenu from '@/components/ui/BloomActionMenu';
import styles from './teacher-bank.module.css';

type Props = {
  trigger: RefObject<HTMLButtonElement | null>;
  disabled: boolean;
  onCorrect: () => void;
  onDelete: () => void;
};

export default function BankTaskMenu({ trigger, disabled, onCorrect, onDelete }: Props) {
  return <BloomActionMenu triggerRef={trigger}
    button={{ disabled, className: styles.taskActionsTrigger, 'aria-label': 'Действия с заданием' }}
    actions={[
      { label: 'Исправить задачу', icon: <FilePenLine size={16} />, run: onCorrect },
      { label: 'Удалить из банка', icon: <Trash2 size={16} />, danger: true, run: onDelete },
    ]}><MoreHorizontal size={20} aria-hidden="true" /></BloomActionMenu>;
}
