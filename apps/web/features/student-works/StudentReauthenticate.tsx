"use client";
import { useId, useRef } from 'react';
import Dialog from '@/components/ui/Dialog';
import { useReauthenticateOwner } from '@/features/auth/useReauthenticateOwner';
import styles from './student-works.module.css';

export default function StudentReauthenticate({ owner, login, onReady }: { owner: string; login: string; onReady: () => void }) {
  const passwordField = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const { password, setPassword, busy, error, setError, submit } = useReauthenticateOwner({
    role: 'student', owner, login, onReady, onFailure: () => passwordField.current?.focus(),
  });
  return <Dialog open onOpenChange={() => {}} title="Войдите, чтобы сохранить ответы" description="Сессия завершилась. Ваш ввод остаётся в этой вкладке." className={`${styles.workDialog} ${styles.formDialog}`} overlayClassName={styles.formOverlay}>
    <form className={styles.reauth} onSubmit={submit}>
      <label className={styles.accountLine}>Логин<input name="username" autoComplete="username" tabIndex={-1} value={login} readOnly /></label>
      <label>Пароль<input ref={passwordField} name="password" aria-describedby={error ? errorId : undefined} aria-label="Пароль для продолжения работы" type="password" autoComplete="current-password" value={password} onChange={(event) => { setPassword(event.target.value); setError(''); }} /></label>
      {error && <p id={errorId} role="alert" className={styles.error}>{error}</p>}
      <button className={styles.primary} disabled={busy || !password}>{busy ? 'Входим…' : 'Войти и продолжить'}</button>
    </form>
  </Dialog>;
}
