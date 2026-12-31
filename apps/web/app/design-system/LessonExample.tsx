import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Download, RefreshCw, Trash2 } from 'lucide-react';
import type { LessonArtifactType } from '@continuum/shared';
import AlertDialog from '@/components/ui/AlertDialog';
import Select from '@/components/ui/Select';
import LessonPanelHeader from '@/features/teacher-library/LessonPanelHeader';
import MaterialSummary, { materials } from '@/features/teacher-library/MaterialSummary';
import library from '@/features/teacher-library/teacher-library.module.css';
import deletion from '@/features/teacher-library/library-delete.module.css';
import action from '@/components/ui/catalog-action.module.css';
import styles from './guide.module.css';

const states = {
  changed: 'Есть изменения', published: 'Опубликовано', draft: 'Черновик',
  blocked: 'Раздел не опубликован', uploading: 'Загрузка файла', publishing: 'Публикация', error: 'Ошибка',
};
type State = keyof typeof states;
const filenames = { pdf: 'main.pdf', interactive: 'math-05.zip', tasks_pdf: 'Задачи.pdf' };
const initialVersions = { pdf: 1, interactive: 3, tasks_pdf: 0 };
const initialTitle = 'Производная функции';

function Lesson({ state, show }: { state: State; show: (state: State) => void }) {
  const [title, setTitle] = useState(initialTitle);
  const [editing, setEditing] = useState(false);
  const [versions, setVersions] = useState(initialVersions);
  const [notes, setNotes] = useState('');
  const [remove, setRemove] = useState<'pdf' | 'tasks_pdf' | 'lesson' | null>(null);
  const [closed, setClosed] = useState(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const id = useId();
  const busy = state === 'publishing' || state === 'uploading';
  const status = state === 'published' || state === 'draft' ? state : 'changed';

  function replace(type: LessonArtifactType) {
    setVersions(previous => ({ ...previous, [type]: previous[type] + 1 }));
    setNotes('');
    show('changed');
  }

  function confirm() {
    if (remove === 'lesson') setClosed(true);
    else if (remove) setVersions(previous => ({ ...previous, [remove]: 0 }));
    setRemove(null);
    setNotes('');
  }

  const editor = editing ? (
    <form className={library.inspectorTitleEdit} onSubmit={event => {
      event.preventDefault();
      const value = String(new FormData(event.currentTarget).get('name')).trim();
      if (value) { setTitle(value); setEditing(false); }
    }}>
      <input autoFocus aria-label="Название занятия" name="name" defaultValue={title} maxLength={200} required />
      <button className={library.save}>Сохранить</button>
      <button className={library.cancelButton} type="button" onClick={() => setEditing(false)}>Отмена</button>
    </form>
  ) : null;

  if (closed) return <div className={styles.empty}>
    <button type="button" className={action.secondary} onClick={() => setClosed(false)}>Вернуть занятие</button>
  </div>;

  return (
    <div className={library.lessonPane}>
      <button type="button" className={library.mobileBack} aria-label="Закрыть пример занятия" onClick={() => setClosed(true)}>
        <ArrowLeft size={18} aria-hidden="true" />
      </button>
      <aside className={library.inspector} aria-label="Пример занятия">
        <LessonPanelHeader title={title} state={status} pending={state === 'publishing'} uploading={state === 'uploading'}
          sectionStatus={state === 'blocked' ? 'draft' : 'published'} onEdit={() => setEditing(true)} editor={editor}
          onPublish={() => { setNotes(''); show('published'); }} />
        {state === 'error' && <p className={library.formError} role="alert">Не удалось опубликовать занятие.</p>}
        <div className={library.materialRows}>
          {(['pdf', 'interactive', 'tasks_pdf'] as const).map(type => {
            const version = versions[type];
            const filename = filenames[type];
            const label = materials[type].title;
            const draft = status !== 'published' && (type === 'interactive' || version > initialVersions[type]);
            return <div className={library.materialRow} key={type}>
              <button type="button" className={library.materialMain} disabled={!version && busy}
                aria-describedby={version ? id + type : undefined}
                onClick={() => version ? setNotes(filename + ' · ' + label + '. В примере доступна только информация о файле.') : replace(type)}>
                <MaterialSummary type={type} descriptionId={id + type} pending={state === 'uploading' && type === 'interactive'}
                  artifact={version ? { filename, version, status: draft ? 'draft' : 'published' } : undefined} />
              </button>
              {version > 0 && <>
                <button className={library.materialAction} aria-label={'Заменить · ' + label} type="button" disabled={busy} onClick={() => replace(type)}>
                  <RefreshCw size={16} strokeWidth={1.7} aria-hidden="true" />
                </button>
                {type === 'interactive' ?
                  <button className={library.materialAction} type="button" aria-label="Сведения о скачивании" onClick={() => setNotes('В рабочем занятии эта кнопка скачивает ' + filename + '.')}>
                    <Download size={18} strokeWidth={1.7} aria-hidden="true" />
                  </button> :
                  <button data-library-delete className={deletion.icon} type="button" disabled={busy} aria-label={'Удалить ' + filename}
                    onClick={event => { trigger.current = event.currentTarget; setRemove(type); }}>
                    <Trash2 size={16} strokeWidth={1.7} aria-hidden="true" />
                  </button>}
              </>}
            </div>;
          })}
        </div>
        <button data-library-delete className={deletion.link} type="button" disabled={busy}
          onClick={event => { trigger.current = event.currentTarget; setRemove('lesson'); }}>
          <Trash2 size={16} strokeWidth={1.7} aria-hidden="true" />Удалить занятие
        </button>
        <p role="status" className={styles.notes}>{notes}</p>
      </aside>
      <AlertDialog open={!!remove} onOpenChange={value => { if (!value) setRemove(null); }} destructive
        title={remove === 'lesson' ? 'Удалить занятие?' : 'Удалить файл?'}
        description="Изменится только этот пример. Его можно восстановить кнопкой «Сначала»."
        confirmText="Удалить" onConfirm={confirm} returnFocus={() => trigger.current?.focus()} />
    </div>
  );
}

export default function LessonExample() {
  const [state, setState] = useState<State>('changed');
  const [width, setWidth] = useState(393);
  const [iteration, setIteration] = useState(0);
  const frame = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(480);
  useLayoutEffect(() => {
    if (!frame.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setLimit(Math.min(480, Math.floor(entry.contentRect.width))));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  const sizes = [320, 393, limit].filter((size, i, all) => size <= limit && all.indexOf(size) === i);
  const selected = Math.min(limit, width);
  return <div ref={frame}>
    <div className={styles.toolbar}>
      <div role="group" aria-label="Ширина примера" className={styles.choices}>
        {sizes.map(size => <button key={size} type="button" aria-pressed={selected === size} onClick={() => setWidth(size)}>{size}</button>)}
      </div>
      <Select aria-label="Состояние занятия" value={state} onChange={event => {
        setState(event.target.value as State);
        setIteration(i => i + 1);
      }}>
        {Object.entries(states).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </Select>
    </div>
    <div className={styles.lesson} style={{ width: selected }}>
      <Lesson key={iteration} state={state} show={setState} />
    </div>
    <div className={styles.foot}>
      <span>Данные примера остаются в этой вкладке.</span>
      <button className={action.text} type="button" onClick={() => { setIteration(i => i + 1); setState('changed'); }}>Сначала</button>
    </div>
  </div>;
}
