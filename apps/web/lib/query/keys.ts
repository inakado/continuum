export const authQueryKeys = {
  session: () => ["identity", "session"] as const,
} as const;

export const studentLibraryQueryKeys = {
  all: () => ["student-library"] as const,
  lesson: (lessonId: string) => ["student-library", "lesson", lessonId] as const,
  interactiveArtifact: (actorId: string, artifactId: string) => ["student-library", "interactive", actorId, artifactId] as const,
} as const;

export const teacherLibraryQueryKeys = {
  all: () => ["teacher-library"] as const,
  removal: (visit?: string) => ["teacher-library", "section-removal", visit] as const,
  lesson: (lessonId: string) => ["teacher-library", "lesson", lessonId] as const,
  interactiveArtifact: (actorId: string, artifactId: string) => ["teacher-library", "interactive", actorId, artifactId] as const,
} as const;

export const teacherStudentsQueryKeys = {
  all: () => ["teacher-students"] as const,
  classes: () => ["teacher-students", "classes"] as const,
} as const;

const bankCatalog = ['teacher-assessment-bank', 'catalog'] as const;
export const teacherBankQueryKeys = {
  all: () => ['teacher-assessment-bank'] as const,
  catalog: () => bankCatalog,
  list: (query: object) => [...bankCatalog, 'list', query] as const,
  task: (id: string, version?: number) => [...bankCatalog, 'task', id, version ?? 'latest'] as const,
  importTask: (id: string, stableId: string) => ['teacher-assessment-bank', 'import', id, stableId] as const,
  correctionImpact: (id: string, importId: string, version: number) => ['teacher-assessment-bank', 'correction-impact', id, importId, version] as const,
  duplicates: (id: string) => ['teacher-assessment-bank', 'duplicates', id] as const,
} as const;

export const teacherWorkQueryKeys = {
  all: () => ['teacher-assessment-works'] as const,
  list: () => ['teacher-assessment-works', 'list'] as const,
  detail: (id: string) => ['teacher-assessment-works', 'detail', id] as const,
  preview: (id: string, version?: number) => ['teacher-assessment-works', 'preview', id, version ?? 'draft'] as const,
  previews: (id: string) => ['teacher-assessment-works', 'preview', id] as const,
} as const;

export const assignmentQueryKeys = {
  all: () => ['teacher-assignments'] as const,
  list: () => ['teacher-assignments', 'list'] as const,
  prepare: (id: string, version?: number) => ['teacher-assignments', 'prepare', id, version ?? 'draft'] as const,
  reports: () => ['teacher-assignments', 'report'] as const,
  report: (id: string) => [...assignmentQueryKeys.reports(), id] as const,
  revocation: (id: string) => ['teacher-assignments', 'revocation', id] as const,
} as const;
export const studentWorkQueryKeys = {
  all: () => ['student-works'] as const,
  list: () => ['student-works', 'list'] as const,
  detail: (id: string) => ['student-works', 'detail', id] as const,
  availability: (id: string) => ['student-works', 'availability', id] as const,
} as const;
export const solutionQueryKeys = {
  answers: (recipientId: string) => ['assessment-solutions', recipientId] as const,
  studentAnswers: (recipientId: string, presentationRevision?: string) => ['assessment-solutions', recipientId, 'student', presentationRevision ?? ''] as const,
} as const;
export const statisticsQueryKeys = {
  all: () => ['teacher-statistics'] as const,
  report: (id: string) => ['teacher-statistics', id] as const,
  detail: (id: string, taskId: string, recipient?: string) => ['teacher-statistics', id, 'task', taskId, recipient ?? 'condition'] as const,
} as const;
export const reviewerQueryKeys = {
  keys: () => ['reviewer-access', 'keys'] as const,
  targets: () => ['reviewer-access', 'targets'] as const,
} as const;
