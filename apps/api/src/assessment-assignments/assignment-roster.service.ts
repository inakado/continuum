import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { inputHash } from './assignment-data';

@Injectable()
export class AssignmentRosterService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  classes(_teacherId: string, versionId?: string, tx?: Prisma.TransactionClient, classIds?: string[]) {
    // Relations may be loaded in separate statements. Keep the account and its profile in one snapshot.
    const read = (client: Prisma.TransactionClient) => this.readClasses(client, versionId, classIds);
    return tx ? read(tx) : this.db.$transaction(read, { isolationLevel: 'RepeatableRead' });
  }
  private async readClasses(tx: Prisma.TransactionClient, versionId?: string, classIds?: string[]) {
    const [classes, assigned, recipients] = await Promise.all([
      tx.schoolClass.findMany({ where: { isArchived: false, ...(classIds ? { id: { in: classIds } } : {}) }, orderBy: [{ academicYear: 'desc' }, { title: 'asc' }], select: {
        id: true, title: true, grade: true, academicYear: true,
        students: { where: { deletedAt: null }, select: { user: { select: { id: true, name: true, login: true, isActive: true } } }, orderBy: [{ user: { name: 'asc' } }, { userId: 'asc' }] },
      } }),
      versionId ? tx.assessmentAssignment.findMany({ where: { versionId }, select: { id: true, classId: true } }) : [],
      versionId ? tx.assessmentRecipient.findMany({ where: { versionId }, select: { studentId: true } }) : [],
    ]);
    const used = new Set(recipients.map((item) => item.studentId));
    const groups = new Map(assigned.map((item) => [item.classId, item.id]));
    return classes.map((item) => {
      const students = item.students.map(({ user }) => ({ ...user, alreadyAssigned: used.has(user.id) }));
      return { id: item.id, title: item.title, grade: item.grade, academicYear: item.academicYear, students,
        assignmentId: groups.get(item.id) ?? null, rosterHash: inputHash({ id: item.id, title: item.title, academicYear: item.academicYear, students }) };
    });
  }
}
