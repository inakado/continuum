"use client";

import type { GradeBand } from '@continuum/shared';
import type { ReactNode } from 'react';
import { useTeacherNavigation } from './TeacherNavigation';
import styles from './teacher-grade-bar.module.css';

const grades: { code: GradeBand; number: string; label: string }[] = [
  { code: 'grade_7', number: '7', label: '7 класс' },
  { code: 'grade_8', number: '8', label: '8 класс' },
  { code: 'grade_9', number: '9', label: '9 класс' },
  { code: 'grade_10_11', number: '10–11', label: '10–11 классы' },
];

export default function TeacherGradeBar({ active, label, onChange, children }: {
  active: GradeBand;
  label: string;
  onChange: (grade: GradeBand) => void;
  children: ReactNode;
}) {
  const navigation = useTeacherNavigation(active, 'local');
  return <div className={styles.bar}>
    <nav ref={navigation} aria-label={label} className={styles.grades}>
      {grades.map(({ code, number, label }) => (
        <button key={code} type="button" aria-label={label}
          aria-current={active === code ? 'page' : undefined}
          onClick={() => { if (code !== active) onChange(code); }}>
          {number}<span aria-hidden="true" />
        </button>
      ))}
    </nav>
    {children}
  </div>;
}
