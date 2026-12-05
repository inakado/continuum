import type { ComponentProps } from 'react';
import { ChevronDown } from 'lucide-react';
import styles from './select.module.css';

export default function Select({ className = '', ...props }: ComponentProps<'select'>) {
  return <span className={styles.wrap}>
    <select className={[styles.control, className].join(' ')} {...props} />
    <ChevronDown size={16} aria-hidden="true" />
  </span>;
}
