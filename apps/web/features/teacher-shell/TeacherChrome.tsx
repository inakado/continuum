"use client";

import { ChartColumn, ClipboardList, FolderOpen, LayoutGrid, Users } from 'lucide-react';
import { useTeacherNavigation } from './TeacherNavigation';
import { useFeedbackMenu } from '@/features/teacher-feedback/FeedbackMenuProvider';
import Link from 'next/link';
import ContinuumHeader from '@/components/ContinuumHeader';
import styles from './teacher-chrome.module.css';

const sections = [
  { id: 'materials', icon: FolderOpen, href: '/teacher/materials', label: 'Материалы' },
  { id: 'students', icon: Users, href: '/teacher/students', label: 'Ученики и доступы' },
  { id: 'bank', icon: LayoutGrid, href: '/teacher/bank', label: 'Банк заданий' },
  { id: 'works', icon: ClipboardList, href: '/teacher/works', label: 'Работы' },
  { id: 'statistics', icon: ChartColumn, href: '/teacher/statistics', label: 'Статистика' },
] as const;

export default function TeacherChrome({ active, beforeLogout, hideSections = false }: { active?: (typeof sections)[number]['id']; beforeLogout?: () => Promise<boolean>; hideSections?: boolean }) {
  const liveMenu = useFeedbackMenu();
  const navigation = useTeacherNavigation(hideSections ? undefined : active);
  return <div className={styles.chrome}>
    <ContinuumHeader homeHref="/teacher" beforeLogout={beforeLogout} profileMenu={liveMenu} />
    <nav inert={hideSections} aria-hidden={hideSections || undefined} ref={navigation} className={styles.nav} aria-label="Разделы учителя">
      {sections.map((section) => <Link key={section.id} href={section.href} aria-current={section.id === active ? 'page' : undefined}>
        <section.icon size={17} strokeWidth={1.7} aria-hidden="true" />{section.label}
        {section.id === active && <span className={styles.indicator} aria-hidden="true" />}
      </Link>)}
    </nav>
  </div>;
}
