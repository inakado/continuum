import type { ReactNode } from 'react';
import type { ReviewFeedback } from '@continuum/shared';
import AssessmentMarkdown from './AssessmentMarkdown';
import styles from './solution-review-feedback.module.css';

const noImages = {};

type Props = {
  feedback?: ReviewFeedback;
  points: number;
  maxPoints: number;
  examTaskNumber?: number;
  children?: ReactNode;
};

export default function SolutionReviewFeedback({ feedback, points, maxPoints, examTaskNumber, children }: Props) {
  const fullScore = points === maxPoints;
  const deductions = fullScore ? [] : feedback?.examDeductions ?? [];
  const criteria = feedback?.teacherCriteria ?? [];
  const missing = criteria.filter(criterion => !criterion.met);
  const awarded = fullScore && criteria.length > 0 && missing.length === 0;

  const score = <span className={styles.score}>
        <span className={styles.srOnly}>Баллы: {points} из {maxPoints}</span>
        <span aria-hidden="true">{points}<span className={styles.denominator}> / {maxPoints}</span></span>
        {awarded && <svg className={styles.mark} role="img" aria-label="Все критерии преподавателя выполнены" viewBox="0 0 24 24">
          <title>Все критерии преподавателя выполнены</title>
          <path d="m4.5 12.3 5.1 5.2C12.2 13.9 16.2 8.9 20 5.9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>}
      </span>;

  if (!deductions.length && !missing.length) {
    return <div className={styles.resultOnly}>{score}{children}</div>;
  }

  return <><section className={styles.review} aria-label="Разбор решения">
    <header className={styles.heading}>
      <h3>Разбор решения</h3>
      {score}
    </header>
    {deductions.length > 0 && <>
      <h4>Критерии ЕГЭ{examTaskNumber && <span className={styles.examNumber}> · задание {examTaskNumber}</span>}</h4>
      <ol className={styles.notes}>{deductions.map((note, index) =>
        <li key={index}><AssessmentMarkdown text={note} images={noImages} /></li>)}</ol>
    </>}
    {missing.length > 0 && <>
      <h4>Критерии преподавателя</h4>
      <ul className={styles.notes}>{missing.map((criterion, index) =>
        <li key={index}><AssessmentMarkdown text={criterion.text} images={noImages} /></li>)}</ul>
    </>}
  </section>{children}</>;
}
