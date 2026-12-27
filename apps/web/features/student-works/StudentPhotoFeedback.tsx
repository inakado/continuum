import { apiErrorMessage } from '@/lib/api/error-message';
import type { StudentSolutionPhotos } from './use-solution-photos';
import styles from './student-works.module.css';

export default function StudentPhotoFeedback({ photos, taskId }: { photos: StudentSolutionPhotos; taskId?: string }) {
  const error = photos.error ?? photos.readError;
  const refreshOnly = photos.readError && !photos.pending;
  const uploadFailed = photos.uploads.some((item) => item.status === 'error');
  if (!error) return null;
  if (uploadFailed !== Boolean(taskId) || (taskId && photos.pendingTaskId !== taskId)) return null;
  return <div className={taskId ? styles.photoFeedback : styles.error} role="alert">{(!taskId || photos.readError) && <p>{apiErrorMessage(error, refreshOnly ? 'Не удалось обновить список фотографий.' : 'Не удалось сохранить фото.')}</p>}
    {refreshOnly
      ? <p>Обновите список, чтобы проверить загрузку.</p>
      : <p>Не закрывайте вкладку. Повторно загрузятся только оставшиеся фото.</p>}
    <div className={styles.dialogActions}><button className={styles.textButton} disabled={photos.busy || photos.refreshing} onClick={() => { void photos.retry(); }}>{refreshOnly ? 'Обновить список фото' : 'Обновить фото и повторить'}</button>
      {photos.pending && !photos.busy && <button className={styles.textButton} onClick={photos.discard}>Убрать незагруженные</button>}
    </div>
  </div>;
}
