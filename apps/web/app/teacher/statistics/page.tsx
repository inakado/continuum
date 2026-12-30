import { buildPageMetadata } from '@/app/page-metadata';
import StatisticsListScreen from '@/features/teacher-statistics/StatisticsListScreen';
export const metadata = buildPageMetadata('Статистика', 'Результаты работ по заданиям, ученикам и классам.');
export default function Page() { return <StatisticsListScreen />; }
