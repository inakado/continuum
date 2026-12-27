"use client";
import { TaskDisclosureSummary } from '@/components/assessment/TaskDisclosure';
import AssessmentHeading from '@/components/assessment/AssessmentHeading';

import type { AssessmentTaskView } from '@continuum/shared';
import { useState, type ReactNode } from 'react';
import { SessionPortal } from '@/components/ui/SessionPortal';
import BankFigureDialog from './BankFigureDialog';
import BankMarkdown from '@/components/assessment/AssessmentMarkdown';
import { pointsLabel, taskGradingLabel, taskSourceDetails, taskSourceLabel, taskTypeLabels } from './task-source';
import { matchingPositionLabel, matchingPositionText } from '@/lib/assessment/matching-position';
import styles from './teacher-bank.module.css';
import { uploadDateLabel } from './upload-date';

export default function BankTaskPreview({ data, compact = false, hideAnswers = false, conditionOnly = false, zoomFigures = false, showAnswerPlaceholder = true, renderDetails }: { data: AssessmentTaskView; compact?: boolean; hideAnswers?: boolean; conditionOnly?: boolean; zoomFigures?: boolean; showAnswerPlaceholder?: boolean; renderDetails?: (sections: { answer: ReactNode; answerLabel: string; metadata: ReactNode }) => ReactNode }) {
  const [figure, setFigure] = useState<HTMLImageElement | null>(null);
  const { task, images } = data;
  const markdownProps = { images, onEnlarge: zoomFigures ? setFigure : undefined };
  const graphPositions = task.type === 'matching' && task.rows.length === 2 && task.rows.every((row) => row.content.includes('!['));
  function correctAnswer() {
    switch (task.type) {
      case 'short_number': return `${task.grading.answer}${task.unit ? ` ${task.unit}` : ''}`;
      case 'short_text': return task.grading.acceptedAnswers.join('; ');
      case 'single_choice': return String(task.options.findIndex(option => option.id === task.grading.correctOptionId) + 1);
      case 'multiple_choice': return task.options.flatMap((option, index) => task.grading.correctOptionIds.includes(option.id) ? [index + 1] : []).join(', ');
      case 'matching': return task.rows.map((row, index) => `${matchingPositionLabel(index)} — ${task.options.findIndex((option) => option.id === task.grading.matches[row.id]) + 1}`).join('; ');
    }
  }
  const extended = task.type === 'extended';
  const answerLabel = extended ? 'Эталонное решение' : data.solution ? 'Ответ и решение' : 'Ответ';
  const solution = data.solution?.trim() ? <BankMarkdown reference={extended} text={data.solution} {...markdownProps} /> : null;
  const answer = extended ? solution : <div><BankMarkdown text={correctAnswer() ?? ''} {...markdownProps} />
      {task.type === 'short_number' && <p className={styles.muted}>Допустимая погрешность: {task.grading.absoluteTolerance}</p>}
      {solution}
    </div>;
  const metadata = <dl>
      <div><dt>Раздел</dt><dd>{task.topicPath[0]}</dd></div>
      {task.topicPath[1] && <div><dt>Подраздел</dt><dd>{task.topicPath[1]}</dd></div>}
      {task.topicPath.length > 2 && <div><dt>Тема</dt><dd>{task.topicPath.slice(2).join(' / ')}</dd></div>}
      <div><dt>Тип задания</dt><dd>{taskTypeLabels[task.type]}</dd></div><div><dt>Правило оценивания</dt><dd>{taskGradingLabel(task)}</dd></div>{taskSourceDetails(task.source).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}<div><dt>ID в банке</dt><dd><code>{task.id}</code></dd></div><div><dt>Версия</dt><dd>{data.version}</dd></div>{data.createdAt && <div><dt>Дата загрузки</dt><dd><time dateTime={data.createdAt}>{uploadDateLabel(data.createdAt)}</time></dd></div>}</dl>;
  return <article className={styles.preview}>
    {!compact && <header className={styles.previewHeader}><AssessmentHeading key={task.id} title={task.title} /><p>{task.topicPath.join(' / ')} · {taskTypeLabels[task.type]} · {pointsLabel(task.maxPoints)}</p><p className={styles.source}>{taskSourceLabel(task.source)}</p></header>}
    <BankMarkdown text={data.statement} {...markdownProps} />
    {figure && <SessionPortal><BankFigureDialog source={figure} onClose={() => setFigure(null)} /></SessionPortal>}
    {'rows' in task && <section className={styles.positions} aria-label="Позиции соответствия"><h3>{graphPositions ? 'Графики' : 'Величины'}</h3><div className={graphPositions ? styles.graphPositions : styles.positionList}>{task.rows.map((row, index) => <div className={styles.positionRow} key={row.id}><span className={styles.optionNumber}>{matchingPositionLabel(index)}</span><BankMarkdown text={matchingPositionText(row.content, index)} {...markdownProps} /></div>)}</div></section>}
    {task.type === 'extended' ? !conditionOnly && showAnswerPlaceholder && <p className={styles.muted}>Ответ — фотографии решения · {pointsLabel(task.maxPoints)}</p> : 'options' in task ? <section className={styles.options} aria-label="Варианты ответа">{task.options.map((option, index) => <div key={option.id}><span className={styles.optionNumber}>{index + 1}</span><BankMarkdown text={option.content} {...markdownProps} /></div>)}</section>
      : !conditionOnly && showAnswerPlaceholder && <label className={styles.answer}>Ответ:<input readOnly aria-label="Поле ответа — предпросмотр" />{'unit' in task ? task.unit : ''}</label>}
    {!hideAnswers && !conditionOnly && (renderDetails ? renderDetails({ answer, answerLabel, metadata }) : <>
      {answer && <details className={styles.details} open={!compact}><TaskDisclosureSummary note="Только преподавателю">{extended ? answerLabel : 'Ответ и проверка'}</TaskDisclosureSummary>{answer}</details>}
      <details className={styles.details}><TaskDisclosureSummary>Источник и сведения</TaskDisclosureSummary>{metadata}</details>
    </>)}
  </article>;
}
