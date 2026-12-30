"use client";
import { useWriteAction } from '@/lib/api/write-owner';
import AssessmentHeading from '@/components/assessment/AssessmentHeading';

import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Maximize2, Minimize2, Upload } from 'lucide-react';
import type { AssessmentBankQuery, AssessmentTaskView } from '@continuum/shared';
import TeacherGradeBar from '@/features/teacher-shell/TeacherGradeBar';
import TeacherChrome from '@/features/teacher-shell/TeacherChrome';
import { SelectionCheckbox } from '@/features/teacher-bulk-actions/BulkActionBar';
import { useBulkDelete } from '@/features/teacher-bulk-actions/use-bulk-delete';
import { teacherBankQueryKeys } from '@/lib/query/keys';
import BankSplitView from './BankSplitView';
import BankTaskPreview from './BankTaskPreview';
import BankTaskDetails from './BankTaskDetails';
import { useTeacherBank, useTeacherBankTask } from './use-teacher-bank';
import { teacherBankApi } from './teacher-bank.api';
import { bankFilterParams, readBankFilters, useBankContextCorrection, useBankFilters } from './use-bank-filters';
import { pointsLabel, taskSourceLabel, taskTypeLabels } from './task-source';
import { uploadDateLabel } from './upload-date';
import BankWorkspaceFilters, { clearedFilters } from './BankWorkspaceFilters';
import BankTaskActions from './BankTaskActions';
import BankTaskCorrection from './BankTaskCorrection';
import BankImportPanel from './BankImportPanel';
import BankDeletionNotice, { type BankDeletion } from './BankDeletionNotice';
import { useBankReadingTransition } from './use-bank-reading-transition';
import { useBankMobileNavigation } from './use-bank-mobile-navigation';
import styles from './bank-workspace.module.css';

function useBankListing() {
  const filters = useBankFilters();
  const { gradeBand, search, topic, topicPath, type, exam, source, uploadedFrom, uploadedBefore, page, taskId } = filters;
  const navigation = useBankMobileNavigation(taskId, filters.update);
  const query = { gradeBand, search, topic, topicPath, type, exam, source, uploadedFrom, uploadedBefore, page };
  const bank = useTeacherBank(query);
  const mobileLink = navigation.isMobile && Boolean(taskId);
  useBankContextCorrection(filters, mobileLink && bank.error ? undefined : bank.data, bank.isFetching);
  const tasks = bank.data?.tasks ?? [];
  const current = tasks.find(task => task.id === taskId) ?? (mobileLink ? undefined : tasks[0]);
  const mobileWaiting = mobileLink && !current;
  const loadingList = bank.isPending || (mobileWaiting && bank.isFetching);
  const view = useTeacherBankTask(current?.id ?? null);
  const index = tasks.findIndex(task => task.id === current?.id);
  function change(patch: Partial<AssessmentBankQuery>, replace = false) { filters.update({ ...patch, page: 1, taskId: null }, replace); }
  return { filters, navigation, query, bank, tasks, current, mobileWaiting, loadingList, view, index, change };
}
type BankListing = ReturnType<typeof useBankListing>;

function BankControls({ listing, exporting, upload, onImport, onExport }: {
  listing: BankListing; exporting: boolean; upload: RefObject<HTMLButtonElement | null>;
  onImport: () => void; onExport: () => void;
}) {
  const { bank, filters, change } = listing;
  return <TeacherGradeBar active={filters.gradeBand} label="Параллели"
    onChange={gradeBand => change({ gradeBand, topic: '', topicPath: undefined, source: undefined })}>
    <div className={styles.collectionActions}>
      <button type="button" className={styles.uploadButton} ref={upload} onClick={onImport}>
        <Upload size={16} aria-hidden="true" />Загрузить пакет
      </button>
      <button type="button" className={styles.exportButton} title="Экспортировать задания по текущим фильтрам"
        disabled={!bank.data?.total && !exporting} aria-disabled={exporting || undefined}
        aria-busy={exporting || undefined} onClick={onExport}>
        <span aria-hidden="true" className={styles.exportMeasure}>Готовим…</span>
        <span aria-live="polite">{exporting ? 'Готовим…' : 'Экспорт'}</span>
      </button>
    </div>
  </TeacherGradeBar>;
}

function BankListHeader({ listing, error }: { listing: BankListing; error: string }) {
  const { query, bank, change } = listing;
  return <>
    <h1 className={styles.collectionHeading} tabIndex={-1}>Банк заданий</h1>
    <BankWorkspaceFilters query={query} paths={bank.data?.topicPaths ?? []} sources={bank.data?.sources ?? []} onChange={change} />
    {error && <p className={styles.error} role="alert">{error}</p>}
  </>;
}

function EmptyBank({ query, reset }: { query: AssessmentBankQuery; reset: () => void }) {
  const { search, topic, topicPath, type, exam, source, uploadedFrom, uploadedBefore } = query;
  const changed = Boolean(search || topic || topicPath?.length || type || exam || source || uploadedFrom || uploadedBefore);
  return <div className={styles.message}>
    <h2>{changed ? 'Ничего не найдено' : 'Задач пока нет'}</h2>
    {changed && <button onClick={reset}>Сбросить фильтры</button>}
  </div>;
}

function BankListError({ bank }: { bank: BankListing['bank'] }) {
  return bank.error && <div role="alert" className={styles.message}><p>{bank.error.message}</p><button onClick={() => void bank.refetch()}>Повторить</button></div>;
}

function BankTopic({ title, path, inline = false }: { title: string; path: string[]; inline?: boolean }) {
  const topic = path.at(-1)?.trim();
  if (!topic || topic === title.trim()) return null;
  return <span>{inline && ' · '}{topic}</span>;
}

type BankSelection = Pick<ReturnType<typeof useBulkDelete>, 'bar' | 'ids' | 'canSelect' | 'toggle'>;
function BankResults({ listing, bulk }: { listing: BankListing; bulk: BankSelection }) {
  const { navigation, filters, bank, tasks, mobileWaiting, current, query, change } = listing;
  const { page, taskId } = filters;
  return <>
    <div className={styles.listHeading}>{bulk.bar}<span className={styles.total}>Всего: {bank.data?.total ?? '…'}</span></div>
    {bank.isPending ? <p role="status" className={styles.loadingState}>Загружаем задачи…</p> :
      bank.error ? !mobileWaiting && <BankListError bank={bank} /> :
      !tasks.length ? <EmptyBank query={query} reset={() => change(clearedFilters)} /> :
      <ul className={styles.taskList} aria-label="Задания банка" tabIndex={0}>{tasks.map(task => <li key={task.id} data-current={task.id === current?.id}>
        <SelectionCheckbox label={`Выбрать задание: ${task.title}`} checked={bulk.ids.has(task.id)} disabled={!bulk.canSelect(task.id)} onChange={() => bulk.toggle(task.id)} />
        <button data-bank-task={task.id} className={styles.taskRow} aria-pressed={taskId === task.id} onClick={() => navigation.select(task.id)}><span className={styles.rowTitle}><strong title={task.title}>{task.title}</strong><span>{pointsLabel(task.maxPoints)}</span></span><span className={styles.rowMeta}><span title={taskSourceLabel(task.source)}>{taskSourceLabel(task.source)}</span>{task.createdAt && <time dateTime={task.createdAt} title="Дата загрузки" aria-label={`Загружено ${uploadDateLabel(task.createdAt)}`}>{uploadDateLabel(task.createdAt)}</time>}</span><span className={styles.rowClassification}><span>{taskTypeLabels[task.type]}</span><BankTopic title={task.title} path={task.topicPath} /></span></button>
      </li>)}</ul>}
    {bank.data && bank.data.total > bank.data.pageSize && <div className={styles.pagination}><button disabled={page === 1} onClick={() => filters.update({ page: page - 1, taskId: null })}>Назад</button><span>{page} / {Math.ceil(bank.data.total / bank.data.pageSize)}</span><button disabled={page * bank.data.pageSize >= bank.data.total} onClick={() => filters.update({ page: page + 1, taskId: null })}>Далее</button></div>}
  </>;
}

function BankReader({ listing, focused, onBack, toggleExpanded, actions }: {
  listing: BankListing; focused: boolean; onBack: () => void; toggleExpanded: () => void; actions: ReactNode;
}) {
  const { bank, tasks, current, mobileWaiting, loadingList, navigation, view, index, query: { page } } = listing;
  const title = view.data?.task.title ?? current?.title ?? '';
  const backButton = <button className={`${styles.iconButton} ${styles.mobileBack}`} aria-label="К списку" title="К списку" onClick={onBack}><ArrowLeft size={18} /></button>;
  const expandLabel = focused ? 'Свернуть задание' : 'Развернуть задание';
  return <section ref={navigation.reader} className={styles.reader} aria-label="Просмотр задания">
    {current ? <>
      <header className={styles.readerHeader}>
        {backButton}
        <div data-reading-anchor className={styles.readerIdentity}>
          <AssessmentHeading key={current.id} title={title} />
          <p title={current.topicPath.join(' → ')}>
            {taskSourceLabel(current.source)}<BankTopic title={title} path={current.topicPath} inline />
          </p>
        </div>
        <div data-reading-anchor className={styles.readerActions}>
          <span className={styles.position}>{(page - 1) * (bank.data?.pageSize ?? 50) + index + 1} / {bank.data?.total}</span>
          <button className={styles.iconButton} aria-label="Предыдущая задача" title="Предыдущая задача" disabled={index <= 0} onClick={() => navigation.select(tasks[index - 1].id)}><ChevronLeft size={19} /></button>
          <button className={styles.iconButton} aria-label="Следующая задача" title="Следующая задача" disabled={index >= tasks.length - 1} onClick={() => navigation.select(tasks[index + 1].id)}><ChevronRight size={19} /></button>
          <button data-reading-target className={styles.iconButton} aria-label={expandLabel} title={expandLabel} aria-expanded={focused} onClick={toggleExpanded}>{focused ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</button>
          {!focused && actions}
        </div>
      </header>
      <div data-reading-anchor data-bank-reader className={styles.readerBody} key={current.id} role="region" aria-label="Условие выбранного задания" aria-busy={view.isPending} tabIndex={0}>{view.isPending ? <p role="status" className={styles.loadingState}>Загружаем условие…</p> : view.error ? <div role="alert"><p>{view.error.message}</p><button onClick={() => void view.refetch()}>Повторить загрузку условия</button></div> : view.data && <BankTaskPreview data={view.data} compact zoomFigures renderDetails={sections => <BankTaskDetails {...sections} />} />}</div>
    </> : mobileWaiting || bank.isPending ? <>
      {mobileWaiting && <header className={styles.readerHeader}>{backButton}</header>}
      <div className={styles.readerBody} aria-busy={loadingList}>{loadingList ? <p role="status" className={styles.loadingState}>Загружаем задания…</p> : <BankListError bank={bank} />}</div>
    </> : <div className={styles.readerEmpty}><h2>Выберите задачу слева</h2><p>Здесь появятся условие, рисунки и ответ.</p></div>}
  </section>;
}

export default function TeacherBankScreen() {
  const removeManyRequest = useWriteAction(teacherBankApi.removeMany);
  const restoreManyRequest = useWriteAction(teacherBankApi.restoreMany);
  const listing = useBankListing();
  const { filters, navigation, query, tasks, current, view, change } = listing;
  const { gradeBand, page, taskId } = filters;
  const [expanded, setExpanded] = useState(false);
  const [importing, setImporting] = useState(false);
  const upload = useRef<HTMLButtonElement>(null);
  const wasImporting = useRef(false);
  useLayoutEffect(() => {
    if (wasImporting.current && !importing) upload.current?.focus();
    wasImporting.current = importing;
  }, [importing]);
  const [correction, setCorrection] = useState<{ task: AssessmentTaskView; trigger: RefObject<HTMLButtonElement | null> } | null>(null);
  const [deletions, setDeletions] = useState<BankDeletion[]>([]);
  const [exporting, setExporting] = useState(false);
  const exportRequest = useRef(false);
  const [error, setError] = useState('');
  const bulk = useBulkDelete({ scope: JSON.stringify(query), items: tasks, queryKey: teacherBankQueryKeys.all(), label: task => task.title,
    title: 'Удалить выбранные задания?', description: 'Задания исчезнут из банка и подбора. В собранных работах останутся. После удаления можно отменить всю операцию.',
    remove: items => removeManyRequest({ items: items.map(task => ({ id: task.id, expectedVersion: task.version, expectedLifecycleRevision: task.lifecycleRevision ?? 1 })) }),
    restore: receipt => restoreManyRequest({ items: receipt.items.map(item => ({ id: item.id, expectedVersion: item.version, expectedDeletionRevision: item.deletionRevision })) }),
  });
  // Native Back and narrowing a desktop preview can both reveal the mobile list.
  if (expanded && navigation.isMobile && !taskId) setExpanded(false);
  const focused = expanded && Boolean(current) && !importing;
  const captureReadingPosition = useBankReadingTransition(navigation.reader, focused);
  function dismissDeletion(deletion: BankDeletion) { setDeletions(items => items.filter(item => item !== deletion)); }
  async function exportTasks() {
    if (exportRequest.current) return;
    exportRequest.current = true;
    setExporting(true); setError('');
    try { await teacherBankApi.export(query); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Не удалось скачать пакет.'); }
    finally { exportRequest.current = false; setExporting(false); }
  }
  return <div className={`${styles.page} ${importing ? styles.importing : ''} ${taskId && !importing ? styles.viewing : ''} ${focused ? styles.expanded : ''}`}>
    <TeacherChrome active="bank" hideSections={focused} />
    {!importing && !focused && !(navigation.isMobile && taskId) &&
      <BankControls listing={listing} exporting={exporting} upload={upload}
        onImport={() => { setExpanded(false); setImporting(true); }} onExport={() => void exportTasks()} />}
    <main className={importing ? styles.importPage : styles.workspace}>{importing ? <BankImportPanel onClose={result => {
      setImporting(false);
      if (result) change({ ...clearedFilters, gradeBand: result.grade ?? gradeBand });
    }} /> : <BankSplitView scope="bank" expanded={focused} list={
      <aside ref={navigation.sidebar} className={styles.sidebar} aria-label="Банк и фильтры" aria-hidden={focused || undefined} inert={focused}>
        <BankListHeader listing={listing} error={error} />
        <div className={styles.notices}>{bulk.notices}{deletions.map(deletion => <BankDeletionNotice key={`${deletion.id}:${deletion.deletionRevision}`} deletion={deletion} onDismiss={() => dismissDeletion(deletion)} onRestored={() => { filters.update({ ...readBankFilters(new URLSearchParams(deletion.query)), taskId: deletion.id }); dismissDeletion(deletion); }} />)}</div>
        <BankResults listing={listing} bulk={bulk} />
      </aside>}>
      <BankReader listing={listing} focused={focused} onBack={() => { setExpanded(false); navigation.back(); }}
        toggleExpanded={() => { captureReadingPosition(); setExpanded(!focused); }}
        actions={<BankTaskActions task={view.data} query={bankFilterParams(filters)} onCorrect={(task, trigger) => setCorrection({ task, trigger })}
          onDeleted={deletion => {
            setDeletions(items => [...items, deletion]);
            filters.update({ page: Math.max(1, page - Number(tasks.length === 1)), taskId: null }, true);
          }} />} />
    </BankSplitView>}</main>{bulk.dialog}{correction && <BankTaskCorrection task={correction.task} trigger={correction.trigger} onClose={() => setCorrection(null)} />}
  </div>;
}
