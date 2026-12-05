"use client";

import FeedbackMenuProvider from '@/features/teacher-feedback/FeedbackMenuProvider';
import RoleGuard from "@/features/auth/RoleGuard";

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  return <RoleGuard requiredRole="teacher"><FeedbackMenuProvider>{children}</FeedbackMenuProvider></RoleGuard>;
}
