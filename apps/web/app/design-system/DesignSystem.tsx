'use client';

import { useCallback, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { BookOpen, LayoutGrid, PanelRight, Type, Waypoints } from 'lucide-react';
import header from '@/components/continuum-header.module.css';
import action from '@/components/ui/catalog-action.module.css';
import { useTeacherNavigation } from '@/features/teacher-shell/TeacherNavigation';
import chrome from '@/features/teacher-shell/teacher-chrome.module.css';
import LessonExample from './LessonExample';
import { ActionsExample, NavigationExample, Reference } from './Examples';
import SettingsPanel from './SettingsPanel';
import { declarations, readValues, type Parameter, type Values } from './settings';
import styles from './guide.module.css';

const tabs = [
  ['lesson', 'Занятие', BookOpen],
  ['controls', 'Кнопки и поля', LayoutGrid],
  ['navigation', 'Навигация', Waypoints],
  ['reference', 'Шрифт и цвет', Type],
] as const;

function subscribe(update: () => void) {
  window.addEventListener('hashchange', update);
  return () => window.removeEventListener('hashchange', update);
}

function currentExample() {
  return tabs.find(([key]) => location.hash === '#' + key)?.[0] ?? 'lesson';
}

export default function DesignSystem() {
  const tab = useSyncExternalStore(subscribe, currentExample, () => 'lesson');
  const navigation = useTeacherNavigation(tab);
  const [base, setBase] = useState<Values>({});
  const [changes, setChanges] = useState<Values>({});
  const [settings, setSettings] = useState(false);
  const [showHits, setShowHits] = useState(false);
  const [original, setOriginal] = useState(false);
  const measure = useCallback((root: HTMLDivElement | null) => {
    if (root) setBase(readValues(root));
  }, []);
  const changed = Object.keys(changes).length > 0;
  const active = original ? {} : changes;

  function update(name: Parameter, value: string) {
    setOriginal(false);
    setChanges(previous => {
      const next = { ...previous, [name]: value };
      if (value === base[name]) delete next[name];
      return next;
    });
  }

  return (
    <div className={styles.guide} ref={measure}>
      <header className={styles.heading}>
        <div className={header.identity}>
          <span className={header.brand}>Континуум</span>
          <span className={header.divider} aria-hidden="true" />
          <h1 className={header.subject}>Дизайн-система</h1>
        </div>
        <button className={action.icon} type="button" aria-label="Параметры примера"
          aria-expanded={settings} aria-controls="settings" onClick={() => setSettings(value => !value)}>
          <PanelRight aria-hidden="true" size={20} />
        </button>
      </header>
      <nav className={chrome.nav} ref={navigation} aria-label="Дизайн-система">
        {tabs.map(([key, title, Icon]) => (
          <a key={key} href={'#' + key} aria-current={key === tab ? 'page' : undefined}>
            <Icon size={17} strokeWidth={1.6} aria-hidden="true" />{title}
            {key === tab && <span className={chrome.indicator} aria-hidden="true" />}
          </a>
        ))}
      </nav>
      <div className={styles.layout}>
        <main className={styles.stage} aria-label="Примеры">
          <div className={styles.switches}>
            <label><input type="checkbox" checked={showHits} onChange={event => setShowHits(event.target.checked)} />Зоны нажатия</label>
            <label><input type="checkbox" checked={changed && original} disabled={!changed} onChange={event => setOriginal(event.target.checked)} />Исходный вид</label>
          </div>
          <div className={styles.example} data-show-hits={showHits || undefined} style={declarations(active) as CSSProperties}>
            {tab === 'lesson' && <LessonExample />}
            {tab === 'controls' && <ActionsExample />}
            {tab === 'navigation' && <NavigationExample />}
            {tab === 'reference' && <Reference values={{ ...base, ...active }} />}
          </div>
        </main>
        <aside id="settings" aria-label="Настройка примера" className={styles.settings} data-open={settings || undefined}>
          {base.accent && <SettingsPanel values={{ ...base, ...changes }} changes={changes} onChange={update}
            onReset={() => { setChanges({}); setOriginal(false); }} />}
        </aside>
      </div>
    </div>
  );
}
