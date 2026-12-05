import { buildPageMetadata } from '@/app/page-metadata';
import TeacherFeedbackScreen from '@/features/teacher-feedback/TeacherFeedbackScreen';
export const metadata = buildPageMetadata('Обращения', 'Сообщения учеников о заданиях и работе сайта.');
export default function TeacherFeedbackPage() { return <TeacherFeedbackScreen />; }
