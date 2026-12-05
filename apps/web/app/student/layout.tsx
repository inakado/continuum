"use client";

import StudentFeedback from '@/features/student-feedback/StudentFeedback';
import RoleGuard from "@/features/auth/RoleGuard";

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return <RoleGuard requiredRole="student"><StudentFeedback>{children}</StudentFeedback></RoleGuard>;
}
