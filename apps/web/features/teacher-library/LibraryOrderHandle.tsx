"use client";
import type { DragEvent } from 'react';
import BloomActionMenu from '@/components/ui/BloomActionMenu';
import { GripVertical } from 'lucide-react';
import styles from './teacher-library.module.css';

type Props = { label: string; index: number; count: number; disabled: boolean;
  onMove: (position: number) => void; onDragStart: (event: DragEvent<HTMLButtonElement>) => void; onDragEnd: () => void };

export default function LibraryOrderHandle({ label, index, count, disabled, onMove, onDragStart, onDragEnd }: Props) {
  return <BloomActionMenu align="start" width={180} caption={`Позиция ${index + 1} из ${count}`}
    button={{
      className: styles.orderHandle, draggable: !disabled && count > 1, disabled: count < 2, 'aria-disabled': disabled,
      'aria-label': `Переместить ${label}`, 'aria-describedby': 'library-order-help',
      title: 'Перетащите, используйте стрелки или откройте меню', onDragStart, onDragEnd,
      onKeyDown: event => {
        const positions: Record<string, number> = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: count - 1 };
        if (event.key in positions) {
          event.preventDefault();
          if (!disabled) onMove(positions[event.key]);
        }
      },
    }}
    actions={[
      { label: 'Выше', disabled: disabled || index === 0, run: () => onMove(index - 1) },
      { label: 'Ниже', disabled: disabled || index === count - 1, run: () => onMove(index + 1) },
      { label: 'В начало', disabled: disabled || index === 0, divider: true, run: () => onMove(0) },
      { label: 'В конец', disabled: disabled || index === count - 1, run: () => onMove(count - 1) },
    ]}><GripVertical aria-hidden="true" size={19} /></BloomActionMenu>;
}
