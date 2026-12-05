"use client";
import AssessmentHeading from '@/components/assessment/AssessmentHeading';
import type { ReactNode, RefObject } from 'react';
import type { AssessmentAnswer, PublicAssessmentItem } from '@continuum/shared';
import AssessmentMarkdown from './AssessmentMarkdown';
import AssessmentAnswerInput from './AssessmentAnswerInput';
import styles from './assessment-questions.module.css';

export default function AssessmentQuestion({ item, answer, position, headingId, headingRef, disabled, onChange, renderExtended, statement }: {
  item: PublicAssessmentItem; answer?: AssessmentAnswer; position: number; headingId: string; headingRef: RefObject<HTMLHeadingElement | null>; disabled: boolean;
  statement?: ReactNode; onChange: (answer: AssessmentAnswer) => void; renderExtended?: (id: string) => ReactNode;
}) {
  return <>
    <AssessmentHeading key={item.id} title={item.title} id={headingId} headingRef={headingRef} className={styles.questionTitle} />
    <fieldset className={styles.questions} disabled={disabled}>
      <legend className={styles.srOnly}>Ответ на задание {position}</legend>
      <article>
        {statement ?? <AssessmentMarkdown text={item.statement} images={item.images} />}
        {item.type === 'extended' ? renderExtended?.(item.id) : <AssessmentAnswerInput item={item} answer={answer} onChange={onChange} />}
      </article>
    </fieldset>
  </>;
}
