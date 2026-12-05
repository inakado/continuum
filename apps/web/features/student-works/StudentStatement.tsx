"use client";

import { Fragment, memo, useId, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { PublicAssessmentItem } from '@continuum/shared';
import AssessmentMarkdown from '@/components/assessment/AssessmentMarkdown';
import styles from './student-statement.module.css';

const wordSelector = '[data-word]';

export default memo(function StudentStatement({ item }: { item: PublicAssessmentItem }) {
  const [marks, setMarks] = useState<Record<string, ReadonlySet<string>>>({});
  const statementKey = `${item.id}\n${item.statement}`;
  const marked = marks[statementKey];
  const listId = useId();
  const [cursor, setCursor] = useState('');

  function toggle(words: string[]) {
    setMarks(previous => {
      const next = new Set(previous[statementKey]);
      const erase = words.every(word => next.has(word));
      for (const word of words) {
        if (erase) next.delete(word);
        else next.add(word);
      }
      return { ...previous, [statementKey]: next };
    });
  }

  function selectWords(event: MouseEvent<HTMLDivElement>) {
    const root = event.currentTarget;
    const selection = window.getSelection();
    if (selection?.rangeCount && !selection.isCollapsed) {
      const range = selection.getRangeAt(0);
      if (!root.contains(range.commonAncestorContainer)) return;
      const words = Array.from(root.querySelectorAll<HTMLElement>(wordSelector))
        .filter(word => range.intersectsNode(word))
        .map(word => word.dataset.word!);
      if (words.length) {
        toggle(words);
        selection.removeAllRanges();
      }
      return;
    }
    const word = (event.target as Element).closest<HTMLElement>(wordSelector);
    if (word) toggle([word.dataset.word!]);
  }

  function navigateWords(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    const words = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(wordSelector));
    const index = Math.max(0, words.findIndex(word => word.id === cursor));
    const word = words[index];
    if (!word) return;
    if (event.key === ' ' || event.key === 'Enter') {
      if (!event.repeat) toggle([word.dataset.word!]);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const next = words[index + (event.key === 'ArrowLeft' ? -1 : 1)];
      if (next) {
        setCursor(next.id);
        next.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      }
    } else return;
    event.preventDefault();
  }

  function markAttributes(id: string) {
    const domId = `${listId}-${id}`;
    const selected = Boolean(marked?.has(id));
    return {
      id: domId,
      'data-word': id,
      'data-cursor': cursor === domId || undefined,
      'data-marked': selected || undefined,
      className: selected ? styles.emphasis : undefined,
      role: cursor ? 'option' : undefined,
      'aria-selected': cursor ? selected : undefined,
    };
  }

  function renderText(value: string, key: string) {
    return <Fragment key={key}>{value.split(/(\s+)/u).map((part, index) => {
      if (!/[\p{L}\p{N}]/u.test(part)) return part;
      const id = `${key}:${index}`;
      return <span key={id} {...markAttributes(id)} data-text={part}>{part}</span>;
    })}</Fragment>;
  }

  return <div className={styles.statement}>
    <div role={cursor ? 'listbox' : 'group'} tabIndex={0}
      aria-label="Условие задачи. Стрелки — переход по словам, пробел — отметить или снять отметку."
      aria-multiselectable={cursor ? true : undefined} aria-activedescendant={cursor || undefined}
      onFocus={event => {
        if (event.target === event.currentTarget && event.currentTarget.matches(':focus-visible')) {
          setCursor(event.currentTarget.querySelector(wordSelector)?.id ?? '');
        }
      }}
      onBlur={() => setCursor('')} onPointerDown={() => setCursor('')}
      onClick={selectWords} onKeyDown={navigateWords}>
      <AssessmentMarkdown text={item.statement} images={item.images} decorations={{ renderText, formulaAttributes: markAttributes }} />
    </div>
  </div>;
});
