"use client";

import { memo, useRef, type ReactNode } from "react";
import { ChevronDown, Inbox, UserRound } from "lucide-react";
import Link from "next/link";
import { useAuthLogout } from "@/features/auth/useAuthLogout";
import { useAuthSession } from "@/features/auth/useAuthSession";
import BloomActionMenu from '@/components/ui/BloomActionMenu';
import styles from "./continuum-header.module.css";

export type ProfileMenuExtension = { label: string; href: string; unreadCount: number; displayName?: string };

type HeaderProps = {
  homeHref: string;
  beforeLogout?: () => Promise<boolean>;
  subject?: ReactNode;
  profileMenu?: ProfileMenuExtension;
  headerAction?: ReactNode;
  lesson?: boolean;
};

function headerClasses(lesson?: boolean) {
  return {
    header: lesson ? `${styles.header} ${styles.lesson}` : styles.header,
    profileButton: lesson ? `${styles.profileButton} ${styles.lessonProfile}` : styles.profileButton,
  };
}

export default memo(function ContinuumHeader({ homeHref, beforeLogout, subject = 'Физика', profileMenu, headerAction, lesson }: HeaderProps) {
  const classes = headerClasses(lesson);
  const session = useAuthSession();
  const logout = useAuthLogout();
  const logoutPending = useRef(false);
  const displayName = profileMenu?.displayName || session.data?.user.name || session.data?.user.login || "Профиль";
  const unread = profileMenu?.unreadCount ?? 0;
  const notice = unread > 0 ? `Новые обращения: ${unread}` : '';
  async function requestLogout() {
    if (logoutPending.current) return;
    logoutPending.current = true;
    try { if (!beforeLogout || await beforeLogout()) await logout(); }
    finally { logoutPending.current = false; }
  }

  return (
    <header className={classes.header}>
      <div className={styles.identity}>
        <Link className={styles.brand} href={homeHref}>
          Континуум
        </Link>
        <span className={styles.divider} aria-hidden="true" />
        <div className={styles.subject}>{subject}</div>
      </div>
      <div className={styles.profile}>{headerAction}
        <BloomActionMenu width={240} button={{ className: classes.profileButton, "aria-label": [`Профиль: ${displayName}`, notice].filter(Boolean).join(', ') }}
          actions={[
            ...(profileMenu ? [{
              label: profileMenu.label, href: profileMenu.href, icon: <Inbox size={17} aria-hidden="true" />,
              trailing: unread > 0 && <>
                <span className={styles.menuCount} aria-hidden="true">{unread}</span>
                <span className={styles.srOnly}>{notice}</span>
              </>,
            }] : []),
            ...(session.data?.user.role === 'teacher' ? [{ label: 'Подключение агента', href: '/teacher/reviewer-access' }] : []),
            { label: 'Выйти', run: () => { void requestLogout(); } },
          ]}>
          <span className={styles.avatar} data-feedback={profileMenu ? true : undefined} aria-hidden="true">
            <UserRound size={profileMenu ? 21 : 24} strokeWidth={1.6} />
            {unread > 0 && <span className={styles.unreadBadge} data-count={unread > 9 ? '9+' : unread} />}
          </span>
          <span className={styles.profileName}>{displayName}</span>
          <ChevronDown aria-hidden="true" size={20} strokeWidth={1.6} />
        </BloomActionMenu>
        {profileMenu && <span role="status" className={styles.srOnly}>{notice}</span>}
      </div>
    </header>
  );
});
