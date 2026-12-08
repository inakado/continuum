"use client";
import { useLayoutEffect, useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { solutionPhotoPolicy, type SolutionAnswer } from '@continuum/shared';
import AssessmentMarkdown from '@/components/assessment/AssessmentMarkdown';
import { TaskDisclosureButton, TaskDisclosureSummary } from '@/components/assessment/TaskDisclosure';
import SolutionReviewFeedback from '@/components/assessment/SolutionReviewFeedback';
import SolutionPhotoList from '@/components/assessment/SolutionPhotoList';
import type { StudentSolutionPhotos } from './use-solution-photos';
import styles from './student-works.module.css';
import { useConfirmation } from '@/components/ui/useConfirmation';
import StudentPhotoMenu from './StudentPhotoMenu';
import StudentPhotoQueue from './StudentPhotoQueue';
import StudentPhotoFeedback from './StudentPhotoFeedback';

export default function StudentSolutionUpload({ taskId, controller, disabled }: { taskId: string; controller: StudentSolutionPhotos; disabled: boolean }) {
  const confirmation = useConfirmation();
  const input = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const replaceId = useRef<string | undefined>(undefined);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const answer = controller.answers.find((item) => item.taskId === taskId);
  const reviewed = Boolean(answer?.publishedReview);
  const blocked = disabled || controller.busy || controller.pending || controller.loading || !answer || answer.locked;
  function choose(files: File[], replacement?: string) {
    setError(''); setDragging(false);
    if (blocked || !files.length) return;
    if (files.some((file) => !solutionPhotoPolicy.contentTypes.some((type) => type === file.type))) { setError('Выберите фотографии в формате JPG, PNG или WebP.'); return; }
    if (files.some((file) => !file.size || file.size > solutionPhotoPolicy.maxBytes)) { setError('Каждая фотография должна быть не больше 10 МБ.'); return; }
    if ((answer?.photos.length ?? 0) + files.length - (replacement ? 1 : 0) > solutionPhotoPolicy.maxPhotos) { setError('Можно добавить не более 10 фотографий к задаче.'); return; }
    controller.add(taskId, files, replacement);
  }
  function picker(id?: string) { replaceId.current = id; if (input.current) { input.current.multiple = !id; input.current.click(); } }
  return <section className={styles.solutionUpload} aria-label="Фотографии решения">
    <PublishedReview key={taskId} answer={answer} />
    {!reviewed && <div className={styles.solutionHeading}><h3>Ваше решение</h3><span>{answer?.locked ? 'Проверено' : answer?.photos.length ? 'Ожидает проверки' : 'Фото ещё не добавлены'}</span></div>}
    {controller.loading && <p role="status">Загружаем фотографии…</p>}
    <input ref={input} type="file" aria-label="Выбрать фотографии решения" className={styles.srOnly} tabIndex={-1} accept="image/jpeg,image/png,image/webp" multiple disabled={blocked} onChange={(event) => { choose(Array.from(event.target.files ?? []), replaceId.current); event.target.value = ''; }} />
    {answer && <SolutionPhotoList photos={answer.photos} attachments={reviewed && answer.locked} actions={answer.locked ? undefined : (id, index) =>
      <StudentPhotoMenu position={index + 1} disabled={blocked} replace={() => picker(id)} remove={trigger => confirmation.ask({
        title: 'Удалить фотографию?', description: `Фото ${index + 1} будет удалено из решения. При необходимости его можно загрузить заново.`,
        confirmText: 'Удалить фото', destructive: true,
        returnFocus: () => (trigger.isConnected ? trigger : addButton.current)?.focus({ preventScroll: true }),
      }, async () => {
        controller.remove(taskId, id);
        if (!await controller.flush()) throw new Error('Не удалось удалить фото. Проверьте соединение и повторите попытку.');
      })} />} />}
    {!answer?.locked && <>
      <div className={`${styles.photoDrop} ${dragging ? styles.photoDropActive : ''}`} aria-busy={controller.busy} onDragOver={(event) => { event.preventDefault(); if (!blocked) setDragging(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }} onDrop={(event) => { event.preventDefault(); choose(Array.from(event.dataTransfer.files)); }}>
        <ImagePlus size={22} aria-hidden="true" /><div><button ref={addButton} type="button" className={styles.textButton} disabled={blocked || answer?.photos.length === solutionPhotoPolicy.maxPhotos} onClick={() => picker()}>Добавить фото</button><span className={styles.dragHint}>или перетащите сюда</span><p>JPG, PNG или WebP · до 10 МБ · не более 10 фото</p></div>
      </div>
      <p className={styles.answerHint}>После загрузки фото сразу доступны преподавателю. До проверки их можно заменить.</p>
    </>}
    <StudentPhotoQueue items={controller.uploads.filter((item) => item.taskId === taskId)} />
    <StudentPhotoFeedback photos={controller} taskId={taskId} />
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {confirmation.dialog}
  </section>;
}

function PublishedReview({ answer }: { answer: SolutionAnswer | undefined }) {
  const [open, setOpen] = useState(false);
  const summary = useRef<HTMLElement>(null);
  const returnToSummary = useRef(false);
  useLayoutEffect(() => {
    if (!open && !returnToSummary.current) return;
    if (returnToSummary.current) summary.current?.focus({ preventScroll: true });
    returnToSummary.current = false;
    summary.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [open]);
  const review = answer?.publishedReview;
  if (!answer || !review) return null;
  const reference = review.referenceSolution;
  return <SolutionReviewFeedback examTaskNumber={answer.examTaskNumber} feedback={review.feedback} points={review.points} maxPoints={answer.maxPoints}>
    {reference?.markdown.trim() && <details className={styles.referenceSolution} onToggle={event => setOpen(event.currentTarget.open)}>
      <TaskDisclosureSummary ref={summary}>Эталонное решение</TaskDisclosureSummary>
      {open && <>
        <AssessmentMarkdown reference text={reference.markdown} images={reference.images} />
        <TaskDisclosureButton aria-expanded={open} onClick={() => {
          returnToSummary.current = true;
          summary.current?.click();
        }}>Свернуть решение</TaskDisclosureButton>
      </>}
    </details>}
  </SolutionReviewFeedback>;
}
