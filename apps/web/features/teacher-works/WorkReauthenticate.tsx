"use client";
import Dialog from '@/components/ui/Dialog';
import { useReauthenticateOwner } from '@/features/auth/useReauthenticateOwner';
import styles from './teacher-works.module.css';

type Props = { owner: string; login: string; opening?: boolean; onReady: () => void; onClose: () => void };

export default function WorkReauthenticate({ owner, login, opening = false, onReady, onClose }: Props) {
  const { password, setPassword, busy, error, submit } = useReauthenticateOwner({
    role: 'teacher', owner, login, onReady,
  });
  const title = opening ? 'Войдите, чтобы открыть работу' : 'Войдите, чтобы сохранить работу';
  const description = opening ? 'Войдите в ту же учётную запись преподавателя.' : 'Войдите в прежний аккаунт, не закрывая вкладку.';
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }} title={title} description={description} className={styles.workDialog} overlayClassName={styles.workOverlay}>
    <form className={styles.reauth} onSubmit={submit}>
      <label>Логин<input autoComplete="username" value={login} readOnly /></label>
      <label>Пароль<input aria-label={opening ? 'Пароль для открытия работы' : 'Пароль для сохранения работы'} type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.dialogActions}><button className={styles.secondary} type="button" disabled={busy} onClick={onClose}>Отмена</button><button className={styles.primary} disabled={busy || !password}>{busy ? 'Входим…' : opening ? 'Войти и открыть' : 'Войти и сохранить'}</button></div>
    </form>
  </Dialog>;
}
