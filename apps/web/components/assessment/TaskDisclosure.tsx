import { ChevronDown } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import styles from './task-disclosure.module.css';

function Chevron() {
  return <ChevronDown className={styles.chevron} size={16} strokeWidth={1.75} aria-hidden="true" />;
}

export function TaskDisclosureButton({ children, ...props }: ComponentProps<'button'>) {
  return <button type="button" className={styles.trigger} {...props}>{children}<Chevron /></button>;
}

export function TaskDisclosureSummary({ children, note, ...props }: ComponentProps<'summary'> & { note?: ReactNode }) {
  return <summary className={styles.trigger} {...props}>{children}<Chevron />{note && <small className={styles.note}>{note}</small>}</summary>;
}
