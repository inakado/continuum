'use client';

import { useRef } from 'react';
import { LessonScaleControls } from '@/components/interactive-lesson/LessonScaleControls';
import { useLessonReadingScale } from './useLessonReadingScale';

export default function LessonReadingScale({ articleId }: { articleId?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const reading = useLessonReadingScale(root, articleId);
  return <LessonScaleControls ref={root} {...reading} />;
}
