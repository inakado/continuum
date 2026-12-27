"use client";
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import TeacherChrome from '@/features/teacher-shell/TeacherChrome';
import { apiErrorMessage } from '@/lib/api/error-message';
import { keyStatus, targetSummary } from './reviewer-labels';
import { useReviewerAccess, useReviewerKeyCreation } from './use-reviewer-access';
import ReviewerKeyForm from './ReviewerKeyForm';
import ReviewerSecret from './ReviewerSecret';
import styles from './reviewer-access.module.css';
import { useConfirmation } from '@/components/ui/useConfirmation';

function ConnectedComputers({ access, uncertain, onRevoked }: {
  access: ReturnType<typeof useReviewerAccess>; uncertain: boolean; onRevoked: (id: string) => void;
}) {
  const confirmation = useConfirmation();
  const { keys, targets, revoke } = access;
  const visibleKeys = keys.data?.filter(key => !key.revokedAt);
  function askToRevoke(id: string, name: string) {
    confirmation.ask({
      title: 'Отозвать ключ?', confirmText: 'Отозвать ключ', destructive: true,
      description: `«${name}» потеряет доступ. Для подключения понадобится новый ключ.`,
    }, async () => {
      await revoke.mutateAsync(id);
      onRevoked(id);
    });
  }
  return <section className={styles.section} aria-label="Подключённые компьютеры">
    {keys.isPending && <p role="status">Загружаем подключения…</p>}
    {keys.error && <div role="alert"><p>{apiErrorMessage(keys.error)}</p>{!uncertain && <button className={styles.textButton} onClick={() => void keys.refetch()}>Повторить</button>}</div>}
    {revoke.error && <p className={styles.error} role="alert">{apiErrorMessage(revoke.error)}</p>}
    {!keys.error && visibleKeys && !visibleKeys.length && <p className={styles.muted}>Нет подключённых компьютеров. Для каждого устройства создайте отдельный ключ.</p>}
    <ul className={styles.list}>{visibleKeys?.map(key => <li key={key.id}>
      <div className={styles.keyDetails}><strong>{key.name}</strong><p>{targetSummary(key, targets.data)}</p><p className={styles.muted}>{keyStatus(key)}</p></div>
      <button type="button" aria-label={`Отозвать ключ «${key.name}»`} className={styles.danger} disabled={revoke.isPending} onClick={() => askToRevoke(key.id, key.name)}>Отозвать</button>
    </li>)}</ul>
    {confirmation.dialog}
  </section>;
}

export default function ReviewerAccessScreen() {
  const access = useReviewerAccess();
  const { keys, targets } = access;
  const creation = useReviewerKeyCreation();
  const [creating, setCreating] = useState(false);
  const connect = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    if (creating || !restoreFocus.current) return;
    restoreFocus.current = false;
    connect.current?.focus();
  }, [creating]);
  const { clear, secret } = creation;
  const closeCreation = useCallback(() => { clear(); setCreating(false); }, [clear]);
  const revoked = secret && keys.data?.some(key => key.id === secret.id && key.revokedAt);
  useLayoutEffect(() => {
    if (revoked) closeCreation();
  }, [revoked, closeCreation]);
  async function checkComputers() {
    if (creation.busy || keys.isFetching) return;
    const result = await keys.refetch();
    if (result.isSuccess) closeCreation();
  }
  const ready = !targets.isPending && !targets.error;
  return <div className={styles.page}>
    <TeacherChrome beforeLogout={async () => { closeCreation(); return true; }} />
    <main className={styles.main}>
      <div className={styles.heading}><h1>Подключение агента</h1>{!creating && !creation.secret && <button ref={connect} type="button" className={styles.primary} disabled={!ready} onClick={() => { restoreFocus.current = true; setCreating(true); }}>Подключить компьютер</button>}</div>
      {targets.isPending && <p role="status">Загружаем классы и учеников…</p>}
      {targets.error && <div role="alert"><p>{apiErrorMessage(targets.error)}</p><button className={styles.textButton} onClick={() => void targets.refetch()}>Повторить</button></div>}
      {creation.secret ? <ReviewerSecret secret={creation.secret.value} done={closeCreation} /> : creating && !creation.uncertain && targets.data &&
        <ReviewerKeyForm targets={targets.data} busy={creation.busy} submit={creation.create} cancel={creation.busy ? creation.cancelPending : closeCreation} />}
      {creation.error && <p className={styles.error} role="alert">{creation.error}</p>}
      {creation.uncertain && <div className={styles.error} role="alert">
        <p>Проверьте список компьютеров. Отзовите несохранённый ключ перед созданием нового.</p>
        <button type="button" className={styles.textButton} disabled={creation.busy || keys.isFetching} onClick={() => void checkComputers()}>Обновить список компьютеров</button>
      </div>}
      <ConnectedComputers access={access} uncertain={creation.uncertain} onRevoked={id => { if (creation.secret?.id === id) closeCreation(); }} />
      <details className={styles.instructions}><summary>Как подключить компьютер</summary><p>Запустите локальный клиент по инструкции и вставьте ключ в скрытый запрос терминала. Он сохранится в «Связке ключей» macOS. Затем давайте агенту задания в чате — без передачи ключа.</p></details>
    </main>
  </div>;
}
