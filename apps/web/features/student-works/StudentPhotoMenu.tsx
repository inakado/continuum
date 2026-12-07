"use client";

import { Ellipsis, ImagePlus, Trash2 } from 'lucide-react';
import { useRef } from 'react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/DropdownMenu';

type Props = {
  position: number;
  disabled: boolean;
  replace: () => void;
  remove: (trigger: HTMLButtonElement) => void;
};

export default function StudentPhotoMenu({ position, disabled, replace, remove }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const openingConfirmation = useRef(false);
  const label = `Действия с фото ${position}`;
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild>
      <button type="button" ref={trigger} disabled={disabled} aria-label={label} title={label}>
        <Ellipsis size={23} fill="currentColor" aria-hidden="true" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" sideOffset={2} collisionPadding={8} aria-label={label} onCloseAutoFocus={event => {
      if (openingConfirmation.current) event.preventDefault();
      openingConfirmation.current = false;
    }}>
      <DropdownMenuItem disabled={disabled} onSelect={replace}><ImagePlus size={16} aria-hidden="true" />Заменить фото</DropdownMenuItem>
      <DropdownMenuItem disabled={disabled} onSelect={() => {
        if (!trigger.current) return;
        openingConfirmation.current = true;
        remove(trigger.current);
      }}><Trash2 size={16} aria-hidden="true" />Удалить фото</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
