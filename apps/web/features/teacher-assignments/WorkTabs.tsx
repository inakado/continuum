"use client";

import Link from 'next/link';
import { useTeacherNavigation } from '@/features/teacher-shell/TeacherNavigation';
import styles from '@/features/teacher-shell/teacher-subnav.module.css';

const tabs = [
  { id: 'works', href: '/teacher/works', label: 'Библиотека работ' },
  { id: 'assignments', href: '/teacher/works/assignments', label: 'Назначения' },
] as const;

export default function WorkTabs({ active }: { active: 'works' | 'assignments' }) {
  const navigation = useTeacherNavigation(active, 'works');
  return <nav ref={navigation} className={styles.tabs} aria-label="Работы и назначения">
    {tabs.map(tab => <Link key={tab.id} href={tab.href} aria-current={active === tab.id ? 'page' : undefined}>
      <span className={styles[tab.id]}>{tab.label}</span>
      {active === tab.id && <span aria-hidden="true" />}
    </Link>)}
  </nav>;
}
