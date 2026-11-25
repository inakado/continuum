"use client";

import { memo, useRef, type ReactNode } from "react";
import { ChevronDown, UserRound } from "lucide-react";
import Link from "next/link";
import { useAuthLogout } from "@/features/auth/useAuthLogout";
import { useAuthSession } from "@/features/auth/useAuthSession";
import BloomActionMenu from '@/components/ui/BloomActionMenu';
import styles from "./continuum-header.module.css";

export default memo(function ContinuumHeader({ homeHref, beforeLogout, subject = 'Физика' }: { homeHref: string; beforeLogout?: () => Promise<boolean>; subject?: ReactNode }) {
  const session = useAuthSession();
  const logout = useAuthLogout();
  const logoutPending = useRef(false);
  const displayName = session.data?.user.name || session.data?.user.login || "Профиль";
  async function requestLogout() {
    if (logoutPending.current) return;
    logoutPending.current = true;
    try { if (!beforeLogout || await beforeLogout()) await logout(); }
    finally { logoutPending.current = false; }
  }

  return (
    <header className={styles.header}>
      <div className={styles.identity}>
        <Link className={styles.brand} href={homeHref}>
          Континуум
        </Link>
        <span className={styles.divider} aria-hidden="true" />
        <div className={styles.subject}>{subject}</div>
      </div>
      <div className={styles.profile}>
        <BloomActionMenu width={240} button={{ className: styles.profileButton, "aria-label": `Профиль: ${displayName}` }}
          actions={[
            ...(session.data?.user.role === 'teacher' ? [{ label: 'Подключение агента', href: '/teacher/reviewer-access' }] : []),
            { label: 'Выйти', run: () => { void requestLogout(); } },
          ]}>
          <UserRound aria-hidden="true" size={24} strokeWidth={1.6} /><span>{displayName}</span>
          <ChevronDown aria-hidden="true" size={20} strokeWidth={1.6} />
        </BloomActionMenu>
      </div>
    </header>
  );
});
