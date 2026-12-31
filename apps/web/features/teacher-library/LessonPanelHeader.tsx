import type { ReactNode } from 'react';
import { CircleCheck, Pencil } from 'lucide-react';
import CompactAction from '@/components/ui/CompactAction';
import styles from './teacher-library.module.css';

const labels = { draft: 'Черновик', changed: 'Есть изменения', published: 'Опубликовано' };

type Props = {
  title: string;
  state: keyof typeof labels;
  pending: boolean;
  uploading: boolean;
  sectionStatus: 'published' | 'draft' | null;
  onEdit: () => void;
  onPublish: () => void;
  editor?: ReactNode;
};

export default function LessonPanelHeader({ title, state, pending, uploading, sectionStatus, onEdit, onPublish, editor }: Props) {
  return (
    <div className={styles.inspectorHeader}>
      {editor ?? (
        <div className={styles.inspectorTitle}>
          <h2>{title}</h2>
          <button aria-label="Переименовать занятие" className={styles.editLesson} onClick={onEdit} type="button">
            <Pencil aria-hidden="true" size={17} strokeWidth={1.7} />
          </button>
        </div>
      )}
      <div className={styles.inspectorState}>
        <span role="status">
          {state === 'published' && <CircleCheck size={15} aria-hidden="true" />}
          {labels[state]}
        </span>
        {state !== 'published' && (
          <CompactAction
            disabled={pending || uploading || sectionStatus !== 'published'}
            aria-busy={pending || undefined}
            onClick={onPublish}
            title={sectionStatus === 'draft' ? 'Сначала опубликуйте раздел' : undefined}
          >
            {pending ? 'Публикуем…' : 'Опубликовать'}
          </CompactAction>
        )}
      </div>
    </div>
  );
}
