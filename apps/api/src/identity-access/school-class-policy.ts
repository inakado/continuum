import { ConflictException, NotFoundException } from '@nestjs/common';
import type { GradeBand, Prisma, SchoolClass } from '@prisma/client';
import type { ClassDeletionSnapshot } from '@continuum/shared';
import type { PrismaService } from '../prisma/prisma.service';
import { isTransactionWriteConflict, retryTransaction } from '../prisma/transaction-retry';

export const classGradeBand = (grade: number): GradeBand => grade >= 10 ? 'grade_10_11' : grade === 9 ? 'grade_9' : grade === 8 ? 'grade_8' : 'grade_7';

export function grantClassLibrary(tx: Prisma.TransactionClient, studentId: string, teacherId: string, grade: number) {
  const gradeBand = classGradeBand(grade);
  return tx.accessGrant.upsert({
    where: { studentId_gradeBand: { studentId, gradeBand } },
    create: { studentId, gradeBand, grantedById: teacherId }, update: {},
  });
}

export const hasDbCode = (error: unknown, code: string) =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === code;

export function isLoginConflict(error: unknown): boolean {
  if (!hasDbCode(error, 'P2002')) return false;
  const target = (error as { meta?: { target?: unknown } }).meta?.target;
  return Array.isArray(target) && target.some((field) => field === 'login' || field === 'email');
}

export async function managedClass(tx: Prisma.TransactionClient, id: string, writable = true) {
  const schoolClass = await tx.schoolClass.findUnique({ where: { id } });
  if (!schoolClass) throw new NotFoundException({ code: 'CLASS_NOT_FOUND', message: 'Класс не найден.' });
  if (writable && schoolClass.isArchived) {
    throw new ConflictException({ code: 'CLASS_ARCHIVED', message: 'Сначала восстановите класс из архива.' });
  }
  return schoolClass;
}

export function classRosterChanged() {
  return new ConflictException({ code: 'CLASS_ROSTER_CHANGED', message: 'Состав класса изменился. Проверьте список учеников.' });
}

export async function confirmedClassStudents(tx: Prisma.TransactionClient, schoolClass: SchoolClass, expected: ClassDeletionSnapshot) {
  if (schoolClass.id !== expected.id || schoolClass.title !== expected.title ||
      schoolClass.grade !== expected.grade || schoolClass.academicYear !== expected.academicYear ||
      schoolClass.isArchived !== expected.isArchived) throw classRosterChanged();

  const students = await tx.studentProfile.findMany({
    where: { classId: schoolClass.id, deletedAt: null },
    select: { userId: true, lifecycleRevision: true, user: { select: { isActive: true, role: true } } },
  });
  const confirmed = new Map(expected.students.map((item) => [item.id, item]));
  if (students.length !== confirmed.size || students.some(({ userId, user, lifecycleRevision }) => {
    const item = confirmed.get(userId);
    return !item || user.role !== 'student' || item.isActive !== user.isActive || item.lifecycleRevision !== lifecycleRevision;
  })) throw classRosterChanged();
  return students.map(({ userId }) => userId);
}

export async function managedStudent(tx: Prisma.TransactionClient, id: string) {
  const student = await tx.user.findFirst({
    where: { id, role: 'student', studentProfile: { is: { deletedAt: null } } },
    select: { id: true, name: true, login: true },
  });
  if (!student) throw new NotFoundException({ code: 'STUDENT_NOT_FOUND', message: 'Ученик не найден.' });
  return student;
}

// Archive, transfer and batch creation serialize against one another; no partial rosters.
export async function classTransaction<T>(prisma: PrismaService, write: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  try {
    return await retryTransaction(
      () => prisma.$transaction(write, { isolationLevel: 'Serializable', timeout: 30000 }),
      (error) => isTransactionWriteConflict(error) || isLoginConflict(error),
    );
  } catch (error) {
    if (isTransactionWriteConflict(error)) throw new ConflictException({ code: 'TRANSACTION_CONFLICT', message: 'Данные изменяются одновременно с другим действием. Повторите запрос.' });
    throw error;
  }
}
