import { useState } from 'react';
import type { GradeBand } from '@continuum/shared';
import { Check, Plus, RotateCcw, X } from 'lucide-react';
import CompactAction from '@/components/ui/CompactAction';
import SearchField from '@/components/ui/SearchField';
import Select from '@/components/ui/Select';
import action from '@/components/ui/catalog-action.module.css';
import SectionIcon from '@/features/teacher-shell/SectionIcon';
import TeacherGradeBar from '@/features/teacher-shell/TeacherGradeBar';
import { useTeacherNavigation } from '@/features/teacher-shell/TeacherNavigation';
import { sections } from '@/features/teacher-shell/teacher-sections';
import chrome from '@/features/teacher-shell/teacher-chrome.module.css';
import subnav from '@/features/teacher-shell/teacher-subnav.module.css';
import { palette, type Values } from './settings';
import styles from './guide.module.css';

const works = [
  { name: 'Тепловые явления', grade: '8' },
  { name: 'Сила и масса', grade: '7' },
  { name: 'Оптика', grade: '8' },
];

export function ActionsExample() {
  const [query, setQuery] = useState('');
  const [grade, setGrade] = useState('');
  const [last, setLast] = useState('');
  const items = works.filter(work => (!grade || work.grade === grade) &&
    work.name.toLowerCase().includes(query.toLowerCase().trim()));
  return <div className={styles.sheet}>
    <h2>Действия</h2>
    <div className={styles.row}>
      <button type="button" className={action.primary} onClick={() => setLast('Главное действие')}>
        <Plus size={16} aria-hidden="true" />Создать работу
      </button>
      <button type="button" className={action.secondary} onClick={() => setLast('Вторичное действие')}>Добавить ученика</button>
      <button type="button" className={action.text} onClick={() => setLast('Текстовая команда')}>Изменить</button>
    </div>
    <div className={styles.row}>
      <CompactAction onClick={() => setLast('Компактная кнопка внутри строки')}>Опубликовать</CompactAction>
      <button type="button" className={action.icon} aria-label="Повторить" onClick={() => setLast('Кнопка со значком')}>
        <RotateCcw aria-hidden="true" size={17} />
      </button>
      <button type="button" className={action.primary} disabled>Сохранить</button>
      <CompactAction disabled aria-busy>Публикуем…</CompactAction>
    </div>
    <div className={styles.row}>
      <button type="button" className={action.neutral} onClick={() => setLast('Отмена')}><X size={16} aria-hidden="true" />Отмена</button>
      <button type="button" className={action.danger} onClick={() => setLast('Подтверждение удаления в диалоге')}>Удалить занятие</button>
    </div>
    <p className={styles.explanation} role="status">{last ? <><Check size={16} aria-hidden="true" />{last}</> : 'Нажмите кнопку, чтобы увидеть её назначение.'}</p>
    <h2>Поиск и фильтр</h2>
    <div className={styles.filter}>
      <label>Поиск<SearchField label="Поиск работы" value={query} onValueChange={setQuery} placeholder="Название работы" /></label>
      <label>Класс<Select value={grade} onChange={event => setGrade(event.target.value)}>
        <option value="">Все классы</option><option value="7">7 класс</option><option value="8">8 класс</option>
      </Select></label>
    </div>
    <ul className={styles.results}>{items.map(work => <li key={work.name}><strong>{work.name}</strong>{work.grade} класс</li>)}</ul>
    {!items.length && <p role="status">Работы не найдены. <button type="button" className={action.text} onClick={() => { setQuery(''); setGrade(''); }}>Сбросить фильтры</button></p>}
  </div>;
}

export function NavigationExample() {
  const [active, setActive] = useState<typeof sections[number]['id']>('materials');
  const [grade, setGrade] = useState<GradeBand>('grade_7');
  const [work, setWork] = useState('works');
  const primary = useTeacherNavigation(active);
  const secondary = useTeacherNavigation(work, 'works');
  return <div className={styles.sheet}>
    <h2>Разделы учителя</h2>
    <nav ref={primary} className={chrome.nav} aria-label="Разделы учителя">
      {sections.map(section => <a key={section.id} className={chrome[section.id]} href={section.href}
        aria-current={active === section.id ? 'page' : undefined}
        onClick={event => { event.preventDefault(); setActive(section.id); }}>
        <SectionIcon name={section.icon} />{section.label}
        {active === section.id && <span className={chrome.indicator} aria-hidden="true" />}
      </a>)}
    </nav>
    <h2>Классы</h2>
    <TeacherGradeBar label="Классы" active={grade} onChange={setGrade}>{null}</TeacherGradeBar>
    <h2>Работы</h2>
    <nav ref={secondary} className={subnav.tabs} aria-label="Работы">
      {([['works', 'Библиотека работ'], ['assignments', 'Назначения']] as const).map(([key, label]) =>
        <a key={key} href="#navigation" className={subnav[key]} aria-current={work === key ? 'page' : undefined}
          onClick={event => { event.preventDefault(); setWork(key); }}>{label}<span aria-hidden="true" /></a>)}
    </nav>
    <p className={styles.explanation}>Синяя линия показывает раздел. Контур отмечает выбор внутри него. Системная настройка уменьшения движения отключает анимацию.</p>
  </div>;
}

export function Reference({ values }: { values: Values }) {
  return <div className={styles.sheet}>
    <h2>Шрифт</h2>
    <div className={styles.specimen}>
      <strong>Производная функции</strong>
      <span>График показывает, как меняется скорость тела.</span>
      <small>Конспект PDF · Версия 1</small>
    </div>
    <p className={styles.explanation}>Medeo Sans для интерфейса. Unbounded 300 для надписи «Континуум».</p>
    <h2>Интервалы</h2>
    <div className={styles.spacing}>
      {[1, 2, 3, 4, 5, 6].map(n => <div key={n}>
        <i aria-hidden="true" style={{ width: 'var(--catalog-space-' + n + ')' }} />{n * 4} px
      </div>)}
    </div>
    <h2>Палитра</h2>
    <dl className={styles.palette}>{palette.map(([key, label]) =>
      <div key={key}><dt><i aria-hidden="true" style={{ background: values[key] }} />{label}</dt><dd><code>{values[key]?.toUpperCase()}</code></dd></div>)}
    </dl>
  </div>;
}
