"use client";

import { Portal } from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { SessionPortal } from './SessionPortal';

export function SessionDialogPortal({ children }: { children: ReactNode }) {
  return <SessionPortal><Portal>{children}</Portal></SessionPortal>;
}
