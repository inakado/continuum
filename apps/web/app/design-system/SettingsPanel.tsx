import { useState } from 'react';
import { Copy, RotateCcw } from 'lucide-react';
import action from '@/components/ui/catalog-action.module.css';
import { colours, contrast, cssFor, dimensions, type Parameter, type Values } from './settings';
import styles from './guide.module.css';

type Props = {
  values: Values;
  changes: Values;
  onChange: (name: Parameter, value: string) => void;
  onReset: () => void;
};

function Export({ changes }: { changes: Values }) {
  const [result, setResult] = useState<'ready' | 'copied' | 'manual'>('ready');
  const css = cssFor(changes);
  async function copy() {
    try {
      await navigator.clipboard.writeText(css);
      setResult('copied');
    } catch {
      setResult('manual');
    }
  }
  return (
    <div className={styles.export}>
      <button type="button" className={action.primary} onClick={copy} disabled={!Object.keys(changes).length}>
        <Copy size={16} aria-hidden="true" />Скопировать изменения
      </button>
      <p role="status">
        {result === 'copied' ? 'CSS скопирован. Его можно прислать в чат.' :
          result === 'manual' ? 'Выделите и скопируйте CSS из поля ниже.' :
          'Меняется только пример. Для переноса в проект пришлите CSS в чат.'}
      </p>
      {Object.keys(changes).length > 0 && (
        <details open={result === 'manual' || undefined}>
          <summary>Показать CSS</summary>
          <textarea aria-label="Изменения CSS" value={css} readOnly rows={Object.keys(changes).length + 2} onFocus={event => event.currentTarget.select()} />
        </details>
      )}
    </div>
  );
}

export default function SettingsPanel({ values, changes, onChange, onReset }: Props) {
  return (
    <>
      <div className={styles.panelHeading}>
        <h2>Параметры</h2>
        <button type="button" disabled={!Object.keys(changes).length} className={action.text} onClick={onReset}>
          <RotateCcw size={15} aria-hidden="true" />Сбросить
        </button>
      </div>
      <div className={styles.sliders}>
        {dimensions.map(([key, label, min, max]) => (
          <label key={key} className={styles.slider}>
            <span>{label}</span><span>{values[key]}</span>
            <input aria-label={label} type="range" min={min} max={max} value={parseFloat(values[key] ?? '') || 0}
              aria-valuetext={values[key]} onChange={event => onChange(key, event.target.value + 'px')} />
          </label>
        ))}
      </div>
      <div className={styles.colours}>
        {colours.map(([key, label]) => {
          const value = values[key];
          const ratio = contrast(value ?? '', values.paper ?? '');
          const target = key === 'action-border' ? 3 : 4.5;
          return (
            <label key={key} className={styles.colour}>
              <input aria-label={label} type="color" value={value ?? '#000000'} onChange={event => onChange(key, event.target.value)} />
              <span>{label}</span>
              <code>{value?.toUpperCase()}</code>
              {ratio !== null && ratio < target && <span role="status" className={styles.warning}>
                На белом фоне контраст {ratio.toFixed(2)} к 1. Ориентир от {target} к 1.
              </span>}
            </label>
          );
        })}
      </div>
      <Export key={cssFor(changes)} changes={changes} />
    </>
  );
}
