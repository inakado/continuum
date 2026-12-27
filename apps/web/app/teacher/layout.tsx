"use client";

import FeedbackMenuProvider from '@/features/teacher-feedback/FeedbackMenuProvider';
import { TeacherNavigationProvider } from '@/features/teacher-shell/TeacherNavigation';
import RoleGuard from "@/features/auth/RoleGuard";

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  return <RoleGuard requiredRole="teacher"><FeedbackMenuProvider>
    <TeacherNavigationProvider>{children}</TeacherNavigationProvider>
  </FeedbackMenuProvider></RoleGuard>;
}
