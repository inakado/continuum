"use client";
import AssessmentHeading from '@/components/assessment/AssessmentHeading';
import type { ComponentProps } from 'react';
import { Check, Minus, X } from 'lucide-react';
import type { PublicAssessmentItem, StudentAnswerKey } from '@continuum/shared';
import AssessmentQuestion from '@/components/assessment/AssessmentQuestion';
import AssessmentAnswerInput from '@/components/assessment/AssessmentAnswerInput';
import AssessmentMarkdown from '@/components/assessment/AssessmentMarkdown';
import question from '@/components/assessment/assessment-questions.module.css';
import { matchingPositionLabel } from '@/lib/assessment/matching-position';
import styles from './student-reviewed-question.module.css';

type Props = ComponentProps<typeof AssessmentQuestion> & {
  answerKey: StudentAnswerKey;
  score: { points: number; maxPoints: number } | undefined;
};
function correctAnswer(item: PublicAssessmentItem, key: StudentAnswerKey) {
  const position = (id: string) => 'options' in item ? String(item.options.findIndex(option => option.id === id) + 1) : '';
  switch (key.type) {
    case 'short_number': return key.value.replace('.', ',').replace(/^-/, '−');
    case 'short_text': return key.value;
    case 'single_choice': return position(key.optionId);
    case 'multiple_choice': return 'options' in item ? item.options.filter(option => key.optionIds.includes(option.id)).map(option => position(option.id)).join(', ') : '';
    case 'matching': return item.type === 'matching' ? item.rows.map((row, index) => `${matchingPositionLabel(index)} — ${position(key.matches[row.id])}`).join(', ') : '';
  }
}
function hasAnswer(answer: Props['answer']) {
  if (!answer) return false;
  switch (answer.type) {
    case 'short_number': case 'short_text': return Boolean(answer.value.trim());
    case 'single_choice': return Boolean(answer.optionId);
    case 'multiple_choice': return answer.optionIds.length > 0;
    case 'matching': return Object.keys(answer.matches).length > 0;
  }
}
function scoreDetails(score: Props['score'], answer: Props['answer']) {
  if (!score) return;
  const tone = score.points === score.maxPoints ? 'correct' : score.points === 0 ? 'incorrect' : 'partial';
  const label = tone === 'correct' ? 'Верно' : tone === 'partial' ? 'Частично верно' : hasAnswer(answer) ? 'Неверно' : 'Нет ответа';
  const Icon = tone === 'correct' ? Check : tone === 'partial' ? Minus : X;
  return { ...score, tone, label, Icon };
}
function CanonicalAnswer({ item, answerKey }: Pick<Props, 'item' | 'answerKey'>) {
  const stacked = (answerKey.type === 'short_text' && answerKey.value.length > 48) || (item.type === 'matching' && item.rows.length > 4);
  return <div className={styles.correctAnswer} data-stacked={stacked}>
    <span>Правильный ответ</span>
    <strong>{correctAnswer(item, answerKey)}{item.type === 'short_number' && item.unit && <small> {item.unit}</small>}</strong>
  </div>;
}
export default function StudentReviewedQuestion(props: Props) {
  const { item, answer, answerKey, score, position, headingId, headingRef } = props;
  if (item.type !== answerKey.type) return <AssessmentQuestion {...props} disabled />;
  const result = scoreDetails(score, answer);
  const keys = answerKey.type === 'single_choice' ? [answerKey.optionId] : answerKey.type === 'multiple_choice' ? answerKey.optionIds : [];
  return <div className={result && styles.reviewed} data-tone={result?.tone}>
    <AssessmentHeading key={item.id} title={item.title} id={headingId} headingRef={headingRef} className={question.questionTitle} />
    <fieldset className={question.questions} disabled><legend className={question.srOnly}>Ответ на задание {position}</legend>
      <article>
        <AssessmentMarkdown text={item.statement} images={item.images} />
        {item.type === 'single_choice' || item.type === 'multiple_choice' ? <div className={question.choices}>{item.options.map((option, index) => {
          const selected = answer?.type === 'single_choice' ? answer.optionId === option.id : answer?.type === 'multiple_choice' && answer.optionIds.includes(option.id);
          const choice = result && (keys.includes(option.id) ? 'correct' : selected ? 'incorrect' : undefined);
          return <label key={option.id} className={styles.choice} data-choice={choice}>
            <span className={question.choiceControl}><input type={item.type === 'single_choice' ? 'radio' : 'checkbox'} name={item.id} aria-label={`Вариант ${index + 1}: ${item.title}`} checked={Boolean(selected)} readOnly /></span>
            <span className={question.optionNumber}>{index + 1}</span><AssessmentMarkdown text={option.content} images={item.images} />
            {choice && <span className={styles.choiceResult} role="img" aria-label={choice === 'correct' ? 'Верный вариант' : 'Неверный вариант'}>{choice === 'correct' ? <Check size={16} aria-hidden="true" /> : <X size={16} aria-hidden="true" />}</span>}
          </label>;
        })}</div> : item.type === 'short_number' || item.type === 'short_text' ? <label className={question.shortAnswer}>Ответ<span className={question.answerValue}><input aria-label={`Ответ: ${item.title}`} value={answer?.type === item.type ? answer.value : ''} readOnly />{item.type === 'short_number' && item.unit && <span className={question.answerUnit}>{item.unit}</span>}</span></label> : <AssessmentAnswerInput item={item} answer={answer} onChange={props.onChange} />}
      </article>
    </fieldset>
    <div className={styles.feedback} role="group" aria-label={`Результат задания ${position}`}>
      {result ? <div className={styles.status}><span><result.Icon size={16} aria-hidden="true" />{result.label}</span><strong aria-label={`${result.points} из ${result.maxPoints} баллов`}>{result.points}<span> / {result.maxPoints}</span></strong></div> : 'Баллы за задание недоступны'}
      {result?.tone !== 'correct' && <CanonicalAnswer item={item} answerKey={answerKey} />}
    </div>
  </div>;
}
