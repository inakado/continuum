import type { WriteOwner } from '@/lib/api/write-owner';
import { StudentsBulkDeleteSchema, StudentsBulkRestoreSchema, StudentsBulkDeletionSchema, StudentsBulkRestoredSchema, type StudentsBulkDelete, type StudentsBulkRestore } from '@continuum/shared';
import {
  SetAccessGrantResultSchema,
  TeacherStudentMutationResultSchema,
  TeacherStudentsSchema,
  type CreateTeacherStudentInput,
  type SetAccessGrantInput,
  type SetStudentActiveInput,
  SchoolClassesSchema, SchoolClassSchema, BulkCreateStudentsResultSchema, StudentClassResultSchema, ResetStudentPasswordResultSchema,
  type SchoolClassInput, type UpdateSchoolClassInput, type BulkCreateStudentsInput,
  DeletedSchoolClassResultSchema, type DeleteSchoolClassInput,
  type UpdateStudentNamesInput,
} from "@continuum/shared";
import { apiRequestParsed } from "@/lib/api/client";

export const teacherStudentsApi = {
  removeMany: (owner: WriteOwner, input: StudentsBulkDelete) => apiRequestParsed('/teacher/students/bulk-delete', StudentsBulkDeletionSchema, { owner, method: 'POST', body: StudentsBulkDeleteSchema.parse(input) }),
  restoreMany: (owner: WriteOwner, input: StudentsBulkRestore) => apiRequestParsed('/teacher/students/bulk-restore', StudentsBulkRestoredSchema, { owner, method: 'POST', body: StudentsBulkRestoreSchema.parse(input) }),
  updateNames: (owner: WriteOwner, { studentId, input }: { studentId: string; input: UpdateStudentNamesInput }) => apiRequestParsed(`/teacher/students/${studentId}/names`, TeacherStudentMutationResultSchema, { owner, method: 'PATCH', body: input }),
  deleteClass: (owner: WriteOwner, { id, ...input }: { id: string } & DeleteSchoolClassInput) => apiRequestParsed(`/teacher/classes/${id}`, DeletedSchoolClassResultSchema, { owner, method: "DELETE", body: input }),
  getClasses: () => apiRequestParsed("/teacher/classes", SchoolClassesSchema),
  createClass: (owner: WriteOwner, input: SchoolClassInput) => apiRequestParsed("/teacher/classes", SchoolClassSchema, { owner, method: "POST", body: input }),
  updateClass: (owner: WriteOwner, { id, input }: { id: string; input: UpdateSchoolClassInput }) => apiRequestParsed(`/teacher/classes/${id}`, SchoolClassSchema, { owner, method: "PATCH", body: input }),
  createStudents: (owner: WriteOwner, input: BulkCreateStudentsInput) => apiRequestParsed("/teacher/classes/students", BulkCreateStudentsResultSchema, { owner, method: "POST", body: input }),
  setClass: (owner: WriteOwner, { studentId, classId }: { studentId: string; classId: string | null }) => apiRequestParsed(`/teacher/students/${studentId}/class`, StudentClassResultSchema, { owner, method: "PATCH", body: { classId } }),
  resetPassword: (owner: WriteOwner, { studentId, requestId }: { studentId: string; requestId: string }) => apiRequestParsed(`/teacher/students/${studentId}/password-reset`, ResetStudentPasswordResultSchema, { owner, method: "POST", body: { requestId } }),
  getStudents: () => apiRequestParsed("/teacher/students", TeacherStudentsSchema),
  createStudent: (owner: WriteOwner, input: CreateTeacherStudentInput) =>
    apiRequestParsed("/teacher/students", TeacherStudentMutationResultSchema, {
      owner,
      method: "POST",
      body: input,
    }),
  setActive: (owner: WriteOwner, { studentId, input }: { studentId: string; input: SetStudentActiveInput }) =>
    apiRequestParsed(
      `/teacher/students/${studentId}/active`,
      TeacherStudentMutationResultSchema,
      { owner, method: "PATCH", body: input },
    ),
  setAccess: (owner: WriteOwner, input: SetAccessGrantInput) =>
    apiRequestParsed("/teacher/library/access-grants", SetAccessGrantResultSchema, {
      owner,
      method: "PUT",
      body: input,
    }),
};
