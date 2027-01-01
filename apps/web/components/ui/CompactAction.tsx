import type { ComponentProps } from 'react';
import styles from './catalog-action.module.css';

type Props = Omit<ComponentProps<'button'>, 'className' | 'children'> & { children: string };

export default function CompactAction({ children, type = 'button', ...props }: Props) {
  return <button {...props} className={styles.compact} type={type}><span>{children}</span></button>;
}
