import type { StatisticsCell } from '@continuum/shared';
import { scoreTone, statisticsStateLabels } from './statistics-table';
import styles from './teacher-statistics.module.css';

export function ScoreValue({ cell, max, compact = false }: { cell: StatisticsCell; max: number; compact?: boolean }) {
  if (cell.state !== 'scored') {
    const status = statisticsStateLabels[cell.state];
    return <span className={styles.muted} title={status}>{compact ? '—' : status}</span>;
  }
  return <span className={styles.scoreValue} data-tone={scoreTone(cell.points, max)}>
    {cell.points}{!compact && <span className={styles.scoreMax}>/{max}</span>}
  </span>;
}
