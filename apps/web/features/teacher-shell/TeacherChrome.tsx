"use client";

import SectionIcon from './SectionIcon';
import { useTeacherNavigation } from './TeacherNavigation';
import { useFeedbackMenu } from '@/features/teacher-feedback/FeedbackMenuProvider';
import Link from 'next/link';
import ContinuumHeader from '@/components/ContinuumHeader';
import styles from './teacher-chrome.module.css';
import { sections } from './teacher-sections';

export default function TeacherChrome({ active, beforeLogout, hideSections = false }: { active?: (typeof sections)[number]['id']; beforeLogout?: () => Promise<boolean>; hideSections?: boolean }) {
  const liveMenu = useFeedbackMenu();
  const navigation = useTeacherNavigation(hideSections ? undefined : active);
  return <div className={styles.chrome}>
    <ContinuumHeader homeHref="/teacher" beforeLogout={beforeLogout} profileMenu={liveMenu} />
    <nav inert={hideSections} aria-hidden={hideSections || undefined} ref={navigation} className={styles.nav} aria-label="Разделы учителя">
      {sections.map((section) => <Link key={section.id} className={styles[section.id]} href={section.href} aria-current={section.id === active ? 'page' : undefined}>
        <SectionIcon name={section.icon} />{section.label}
        {section.id === active && <span className={styles.indicator} aria-hidden="true" />}
      </Link>)}
    </nav>
  </div>;
}
