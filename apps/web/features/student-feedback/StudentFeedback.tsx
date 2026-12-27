"use client";

import { useWriteAction } from '@/lib/api/write-owner';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { MessageCircleWarning, ScanLine } from 'lucide-react';
import Dialog from '@/components/ui/Dialog';
import Select from '@/components/ui/Select';
import workStyles from '@/features/student-works/student-works.module.css';
import type { FeedbackInput } from '@continuum/shared';
import { ApiError } from '@/lib/api/client';
import { feedbackApi } from '@/lib/feedback/api';
import { FeedbackActionContext } from './FeedbackAction';
import { feedbackCategories as categories } from '@continuum/shared';
import RegionPicker from './RegionPicker';
import { capturePage, crop, type Region } from './capture';
import styles from './student-feedback.module.css';

type Step = 'idle' | 'loading' | 'select' | 'edit' | 'sent';

function FeedbackActions({ pending, retrying, comment, error, close }: {
  pending: boolean; retrying: boolean; comment: string; error: string; close: () => void;
}) {
  const submitLabel = pending ? 'Отправляем…' : retrying ? 'Повторить отправку' : 'Отправить';
  return <>
    {error && <p role="alert" className={workStyles.error}>{error}</p>}
    <div className={styles.actions}>
      <button className={workStyles.secondary} type="button" disabled={pending} onClick={close}>{retrying ? 'Закрыть' : 'Отмена'}</button>
      <button className={workStyles.primary} disabled={pending || (!retrying && !comment.trim())}>{submitLabel}</button>
    </div>
  </>;
}

export default function StudentFeedback({ children }: { children: ReactNode }) {
  const sendFeedback = useWriteAction(feedbackApi.send);
  const [unconfirmed, setUnconfirmed] = useState<FeedbackInput | null>(null);
  const sending = useRef(false);
  const [pending, setPending] = useState(false);
  const locked = pending || unconfirmed !== null;
  const page = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const tooltipId = useId();
  const [showTip, setShowTip] = useState(false);
  useEffect(() => {
    if (!showTip) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') setShowTip(false);
    }
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [showTip]);
  const generation = useRef(0);
  const [step, setStep] = useState<Step>('idle');
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [context, setContext] = useState('');
  const [comment, setComment] = useState('');
  const [category, setCategory] = useState<FeedbackInput['category']>('Другое');
  const [error, setError] = useState('');
  const recapturing = useRef(false);
  function close() {
    if (sending.current) return;
    setUnconfirmed(null);
    generation.current++;
    setCanvas(null); setImage(null); setComment(''); setError(''); setCategory('Другое'); setStep('idle');
  }
  function cancelSelection() {
    if (!recapturing.current) { close(); return; }
    generation.current++; setCanvas(null); setStep('edit');
  }
  async function startCapture() {
    if (!page.current || locked) return;
    setShowTip(false);
    recapturing.current = step === 'edit';
    const token = ++generation.current;
    const question = page.current.querySelector('article')?.closest('fieldset')?.parentElement?.querySelector('h2')?.getAttribute('aria-label');
    const heading = page.current.querySelector('main h1, header h1')?.textContent?.trim() || document.title.split('|')[0].trim();
    setContext([heading || 'Кабинет ученика', question].filter(Boolean).join(' · ').slice(0, 300));
    setStep('loading'); setError('');
    try {
      const snapshot = await capturePage(page.current);
      if (token === generation.current) { setCanvas(snapshot); setStep('select'); }
    } catch {
      if (token === generation.current) { setError('Не удалось подготовить снимок. Можно повторить или отправить комментарий.'); setStep('edit'); }
    }
  }
  function choose(region: Region) {
    if (!canvas) return;
    try { setImage(crop(canvas, region)); setError(''); }
    catch { setError('Не удалось вырезать фрагмент. Попробуйте выбрать его ещё раз.'); }
    setCanvas(null); setStep('edit');
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending.current || (!unconfirmed && !comment.trim())) return;
    const input = unconfirmed ?? { id: crypto.randomUUID(), context, comment: comment.trim(), category, image };
    sending.current = true;
    setPending(true);
    setError('');
    try {
      await sendFeedback(input);
      setUnconfirmed(null);
      setStep('sent');
    } catch (cause) {
      // Отказ при повторе не исключает, что первая отправка уже дошла.
      if (!unconfirmed && cause instanceof ApiError && [400, 413, 422].includes(cause.status)) {
        setError(cause.status === 413 ? 'Снимок слишком большой. Выберите фрагмент поменьше.' : 'Обращение не принято. Проверьте комментарий и снимок.');
      } else {
        setUnconfirmed(input);
        setError('Отправка не подтверждена. Повтор без изменений не создаст копию.');
      }
    } finally {
      sending.current = false;
      setPending(false);
    }
  }
  const picking = step === 'select';
  const fields = unconfirmed ?? { category, comment };
  const launch = <span className={styles.trigger}
    onPointerEnter={event => { if (event.pointerType === 'mouse') setShowTip(true); }}
    onPointerLeave={() => setShowTip(false)}>
    <button ref={trigger} type="button" className={styles.launch} aria-labelledby={tooltipId}
      onFocus={event => setShowTip(event.currentTarget.matches(':focus-visible'))}
      onBlur={() => setShowTip(false)} onClick={startCapture}>
      <MessageCircleWarning size={21} strokeWidth={1.65} aria-hidden />
    </button>
    <span id={tooltipId} role="tooltip" className={styles.tip} hidden={!showTip || step !== 'idle'}>Сообщить о проблеме</span>
  </span>;
  return <>
    <FeedbackActionContext.Provider value={launch}><div ref={page}>{children}</div></FeedbackActionContext.Provider>
    <Dialog open={step !== 'idle'} onOpenChange={open => { if (!open) { if (picking || step === 'loading') cancelSelection(); else close(); } }}
      title={picking ? <span className={styles.srOnly}>Выбор фрагмента</span> : step === 'sent' ? 'Обращение отправлено' : 'Сообщить о проблеме'}
      description={picking ? <span className={styles.srOnly}>Выделите прямоугольник или приложите всю видимую область.</span>
        : step === 'sent' ? 'Обращение появилось в общей очереди преподавателей.'
        : step === 'loading' ? 'Готовим снимок страницы…' : context}
      className={picking ? styles.picker : `${workStyles.workDialog} ${workStyles.formDialog}`}
      overlayClassName={workStyles.formOverlay}
      onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus(); }}>
      {picking && canvas && <RegionPicker canvas={canvas} choose={choose} cancel={cancelSelection} />}
      {step === 'loading' && <div className={styles.actions}>
        <button className={workStyles.secondary} onClick={cancelSelection}>Отмена</button>
      </div>}
      {step === 'edit' && <form onSubmit={send} className={styles.form}>
        <div className={styles.attachment}>
          {image && <div className={styles.preview}><img src={image} alt="Фрагмент, который увидит преподаватель" /></div>}
          <button type="button" className={workStyles.textButton} disabled={locked} onClick={startCapture}>
            <ScanLine size={16} aria-hidden />{image ? 'Выбрать другую область' : 'Приложить фрагмент'}
          </button>
        </div>
        <label>Категория
          <Select disabled={locked} value={fields.category} onChange={event => setCategory(categories[event.target.selectedIndex])}>
            {categories.map(value => <option key={value}>{value}</option>)}
          </Select>
        </label>
        <label>Комментарий
          <textarea disabled={pending} readOnly={Boolean(unconfirmed)} className={styles.comment} required={!unconfirmed} maxLength={2500} rows={3} value={fields.comment}
            placeholder="Что здесь стоит исправить?" onChange={event => setComment(event.target.value)} />
        </label>
        <FeedbackActions pending={pending} retrying={Boolean(unconfirmed)} comment={fields.comment} error={error} close={close} />
      </form>}
      {step === 'sent' && <div className={styles.receipt}>
        <button className={workStyles.primary} onClick={close}>Вернуться</button>
      </div>}
    </Dialog>
  </>;
}
