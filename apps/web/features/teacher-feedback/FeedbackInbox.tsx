"use client";

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import Select from '@/components/ui/Select';
import TeacherChrome from '@/features/teacher-shell/TeacherChrome';
import work from '@/features/teacher-works/teacher-works.module.css';
import { feedbackCategories as categories, type FeedbackSummary, type FeedbackChange } from '@continuum/shared';
import styles from './teacher-feedback.module.css';

const timestamp = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

type Props = {
  reports: FeedbackSummary[];
  loaded: boolean;
  error: string;
  change: (id: string, action: FeedbackChange) => void;
  attachment: (report: FeedbackSummary) => ReactNode;
};
export function FeedbackImage({ image }: { image: string | null }) {
  return image && <figure className={styles.figure}>
    <figcaption>Снимок ученика</figcaption>
    <img src={image} alt="Фрагмент страницы, выбранный учеником" />
  </figure>;
}

export default function FeedbackInbox({ reports, loaded, error, change, attachment }: Props) {
  const [selected, setSelected] = useState<string>();
  const [done, setDone] = useState(false);
  const details = useRef<HTMLHeadingElement>(null);
  const lastRow = useRef<HTMLButtonElement | null>(null);
  const restoreRow = useRef(false);
  useEffect(() => {
    if (selected) details.current?.focus();
    else if (restoreRow.current) {
      restoreRow.current = false;
      lastRow.current?.focus();
    }
  }, [selected]);

  const current = reports.find(report => report.id === selected);
  const completedView = current ? current.status === 'Выполнено' : done;
  const pending = reports.filter(report => report.status !== 'Выполнено').length;
  const shown = reports.filter(report => (report.status === 'Выполнено') === completedView);
  function showList(completed: boolean) {
    setSelected(undefined);
    setDone(completed);
  }

  return <div className={work.page}>
    <TeacherChrome />
    <main className={work.main} id="feedback" data-reader={Boolean(current)}>
      <header className={`${work.heading} ${styles.overview}`}><div><h1>Обращения</h1><p>Сообщения учеников о заданиях и работе сайта</p></div></header>
      <div className={styles.filters} role="group" aria-label="Статус обращений">
        <button className={styles.filter} aria-pressed={!completedView} onClick={() => showList(false)}>Открытые <span>{pending}</span></button>
        <button className={styles.filter} aria-pressed={completedView} onClick={() => showList(true)}>Выполненные <span>{reports.length - pending}</span></button>
      </div>
      {error && <p className={work.error} role="alert">{error}</p>}
      {!loaded && <p role="status">Загружаем обращения…</p>}
      {loaded && !shown.length && !error && <div className={styles.empty}>
        <h2>{completedView ? 'Выполненных обращений пока нет' : 'Открытых обращений пока нет'}</h2>
        <p>{completedView ? 'Здесь появятся обращения, которые преподаватели отметят выполненными.' : 'Новые сообщения учеников появятся здесь.'}</p>
      </div>}
      {shown.length > 0 && <div className={styles.workspace} data-detail={Boolean(current)}>
        <section className={styles.queue} aria-label="Список обращений">
          <div className={styles.columns} aria-hidden="true">
            <span>Обращение</span><span>Категория</span><span>Статус</span><span>Получено</span>
          </div>
          <ul className={styles.list}>{shown.map(report => <li key={report.id}>
            <button type="button" className={styles.row} aria-pressed={report.id === selected}
              onClick={event => {
                lastRow.current = event.currentTarget;
                if (report.status === 'Новое') change(report.id, { action: 'read' });
                setSelected(report.id);
              }}>
              <span className={styles.subject}><strong>{report.comment}</strong><small>{report.context}</small></span>
              <span className={styles.category}>{report.category}</span>
              <span className={styles.status} data-status={report.status}>{report.status}</span>
              <time className={styles.date} dateTime={new Date(report.created).toISOString()}>{timestamp.format(report.created)}</time>
            </button>
          </li>)}</ul>
        </section>
        {current && <section className={styles.reader} aria-label="Выбранное обращение">
          <button type="button" className={work.textButton} onClick={() => {
            restoreRow.current = true;
            showList(completedView);
          }}><ArrowLeft size={16} aria-hidden />К списку</button>
          <header className={styles.readerHeader}>
            <h2 ref={details} tabIndex={-1}>{current.context}</h2>
            <p>{current.student} <span aria-hidden>·</span> <time dateTime={new Date(current.created).toISOString()}>{timestamp.format(current.created)}</time></p>
          </header>
          <p className={styles.comment}>{current.comment}</p>
          {attachment(current)}
          <div className={styles.controls}>
            <label>Категория<Select value={current.category} onChange={event => change(current.id, { action: 'classify', category: categories[event.target.selectedIndex] })}>
              {categories.map(category => <option key={category}>{category}</option>)}
            </Select></label>
            {current.status === 'Выполнено' ? <span className={styles.finished}><Check size={16} aria-hidden />Выполнено</span> :
              <button className={work.primary} onClick={() => {
                change(current.id, { action: 'complete' });
                details.current?.focus({ preventScroll: true });
              }}><Check size={16} aria-hidden />Выполнено</button>}
          </div>
        </section>}
      </div>}
    </main>
  </div>;
}
