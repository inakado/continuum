"use client";

import { type ReactNode, useEffect, useState } from "react";
import { useWriteBoundary } from "./useWriteBoundary";
import { WriteOwnerContext } from "@/lib/api/write-owner";
import { matchQuery, useQueryClient } from "@tanstack/react-query";
import { SessionHidden } from '@/components/ui/SessionPortal';
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuthSession } from "./useAuthSession";
import { clearAnswerDrafts } from '@/lib/assessment/answer-draft';
import { clearReportSearches } from '@/lib/assessment/report-search';
import { observeSessionChanges } from '@/lib/auth/session-change';
import { authQueryKeys } from '@/lib/query/keys';
import styles from "./role-guard.module.css";

type RoleGuardProps = {
  requiredRole: "admin" | "teacher" | "student";
  children: ReactNode;
};

type Role = RoleGuardProps['requiredRole'];

function editorPath(role: Role, pathname: string | null) {
  if (!pathname) return null;
  if (role === 'student' && /^\/student\/works\/[^/]+$/.test(pathname)) return pathname;
  if (role === 'teacher' && /^\/teacher\/works\/[0-9a-f-]{36}$/i.test(pathname)) return pathname;
  return null;
}

function useVerifiedSession(enabled: boolean) {
  const cache = useQueryClient();
  const session = useAuthSession(enabled);
  const [announced, setAnnounced] = useState(false);
  const { isFetchedAfterMount, isPending, refetch } = session;
  const cachedOnly = !isPending && isFetchedAfterMount === false;

  useEffect(() => {
    // A tab can miss session changes while no protected layout is mounted.
    if (enabled && cachedOnly) void refetch({ cancelRefetch: false });
  }, [cachedOnly, enabled, refetch]);

  useEffect(() => {
    if (!enabled) return;
    return observeSessionChanges(() => {
      const filter = { queryKey: authQueryKeys.session(), exact: true };
      // Even an initial request in flight may still carry the previous cookie.
      void cache.cancelQueries(filter).then(() => {
        const refresh = cache.invalidateQueries(filter);
        setAnnounced(true);
        return refresh;
      });
    });
  }, [enabled, cache]);

  // Unlike ordinary expiry, an explicit account change must lock an open editor.
  const verified = session.isSuccess && session.data && !session.isFetching && !session.isPaused
    && !cache.getQueryState(authQueryKeys.session())?.isInvalidated;
  useEffect(() => {
    if (announced && verified) setAnnounced(false);
  }, [announced, verified]);

  return { session, waiting: isPending || cachedOnly, announced: announced && !verified };
}

function useSessionOwner(requiredRole: Role, workPath: string | null, enabled: boolean) {
  const cache = useQueryClient();
  const { session, waiting, announced } = useVerifiedSession(enabled);
  const user = session.data?.user;
  const { owner, writer, dirty, rejected, setOwner } = useWriteBoundary();
  const changedUser = Boolean(owner && user && (user.id !== owner.id || user.role !== requiredRole));
  const preserveWork = Boolean(workPath && owner?.workPath === workPath);
  // A session check can beat the response to an in-flight save. Keep the draft in both orders.
  const mismatch = Boolean(owner && owner.workPath === workPath && (rejected || (dirty && changedUser)));

  useEffect(() => {
    if (mismatch && !rejected) writer?.onMismatch();
  }, [mismatch, rejected, writer]);

  async function checkOwner() {
    await cache.cancelQueries({ queryKey: authQueryKeys.session(), exact: true });
    const result = await session.refetch();
    if (result.isSuccess && result.data?.user.id === owner?.id && result.data?.user.role === requiredRole) {
      writer?.resume();
    }
  }

  useEffect(() => {
    if (!enabled || waiting || mismatch || session.isError) return;
    if (!owner || changedUser || (!user && !preserveWork)) {
      // On a new layout the previous data owner is unknown. Keep only the verified session.
      cache.removeQueries({ predicate: query => !matchQuery({ queryKey: authQueryKeys.session(), exact: true }, query) });
      cache.getMutationCache().clear();
      if (owner) clearReportSearches();
      if (user?.role !== requiredRole) setOwner(null);
    }
    if (user?.role === requiredRole && (user.id !== owner?.id || owner?.workPath !== workPath)) {
      if (user.id !== owner?.id) clearAnswerDrafts(user.id);
      setOwner({ id: user.id, workPath });
    }
  }, [cache, changedUser, enabled, mismatch, owner, preserveWork, requiredRole, session.isError, setOwner, user, waiting, workPath]);

  const blocked = waiting || changedUser || (!owner && user?.role === requiredRole && !session.isError);
  return { user, owner, writer, mismatch, checkOwner, blocked, preserveWork, announced, isError: session.isError || (announced && session.isPaused), isFetching: session.isFetching, refetch: session.refetch };
}

function sessionNotice({ user, preserveWork, announced, isError, isFetching, refetch, mismatch, checkOwner }: ReturnType<typeof useSessionOwner>) {
  if (mismatch) return (
    <div className={styles.state} role="alert">
      <h1 className={styles.title}>Аккаунт изменился</h1>
      <div className={styles.subtitle}>Войдите в прежний аккаунт и повторите действие.</div>
      <a className={styles.retry} href="/login" target="_blank" rel="noopener noreferrer">Открыть вход в новой вкладке</a>
      <button className={styles.retry} type="button" disabled={isFetching} onClick={() => { void checkOwner(); }}>
        {isFetching ? 'Проверяем…' : 'Проверить вход'}
      </button>
    </div>
  );
  if (preserveWork && !announced) return null;
  if (isError) return (
    <div className={styles.state}>
      <h1 className={styles.title}>Сервис временно недоступен</h1>
      <div className={styles.subtitle}>Проверьте подключение и повторите.</div>
      <button className={styles.retry} type="button" disabled={isFetching} onClick={() => { void refetch(); }}>Повторить</button>
    </div>
  );
  if (isFetching || (announced && user)) return <div className={styles.state}>Проверка доступа…</div>;
  if (preserveWork && !user) return (
    <div className={styles.state}>
      <h1 className={styles.title}>В другой вкладке выполнен выход</h1>
      <div className={styles.subtitle}>Оставьте эту вкладку открытой. Войдите в прежний аккаунт в другой вкладке.</div>
      <a className={styles.retry} href="/login" target="_blank" rel="noopener noreferrer">Открыть вход в новой вкладке</a>
      <button className={styles.retry} type="button" onClick={() => { void refetch(); }}>Проверить вход</button>
    </div>
  );
  return null;
}

export default function RoleGuard({ requiredRole, children }: RoleGuardProps) {
  const pathname = usePathname();
  const router = useRouter();
  const allowBypass = pathname?.endsWith("/login");
  const workPath = editorPath(requiredRole, pathname);
  const access = useSessionOwner(requiredRole, workPath, !allowBypass);
  const { user, owner, blocked, preserveWork, isError, mismatch } = access;

  useEffect(() => {
    if (!allowBypass && !mismatch && !preserveWork && !blocked && !isError && !user) {
      router.replace(requiredRole === 'student' && workPath ? `/login?returnTo=${encodeURIComponent(workPath)}` : '/login');
    }
  }, [allowBypass, blocked, isError, mismatch, preserveWork, requiredRole, router, user, workPath]);

  if (allowBypass) return <>{children}</>;

  if (blocked && !mismatch) {
    return <div className={styles.state}>Проверка доступа…</div>;
  }

  const notice = sessionNotice(access);
  if (!mismatch && notice && !preserveWork && (!owner || !user)) return notice;

  if (!mismatch && !user && !preserveWork) {
    return <div className={styles.state}>Переход ко входу…</div>;
  }

  if (!mismatch && user && user.role !== requiredRole) {
    return (
      <div className={styles.state}>
        <h1 className={styles.title}>Раздел недоступен</h1>
        <div className={styles.subtitle}>У вашей учётной записи нет доступа к этому разделу.</div>
        <Link className={styles.retry} href="/" replace>В свой раздел</Link>
      </div>
    );
  }

  const hidden = notice !== null;
  return (
    <>
      <SessionHidden key={owner?.id} value={hidden}>
        <WriteOwnerContext value={access.writer}>
          <div style={{ display: hidden ? 'none' : 'contents' }}>{children}</div>
        </WriteOwnerContext>
      </SessionHidden>
      {notice}
    </>
  );
}
