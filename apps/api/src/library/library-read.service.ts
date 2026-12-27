import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  GradeBand,
  LessonArtifactViewResult,
  LessonDetail,
  StudentLibrary,
  TeacherLessonDetail,
  TeacherLibrary,
  InteractiveLessonDocument,
} from '@continuum/shared';
import { LessonArtifactType as DbLessonArtifactType, PublicationStatus } from '@prisma/client';
import { ObjectStorageService } from '../infra/storage/object-storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { lessonPdfSource, lessonPdfUrl, pdfFields } from './lesson-pdf';
import { readSectionForDeletion } from './section-deletion';
import { mapLessonDetail, mapLibrarySection } from './library.mapper';
import { assertInteractiveSize, interactiveHash, interactivePackageError, parseInteractiveArchive, readInteractiveBytes } from './interactive-archive';

const gradeBandOrder: GradeBand[] = ['grade_7', 'grade_8', 'grade_9', 'grade_10_11'];
const studentPdfTypes = [DbLessonArtifactType.pdf, DbLessonArtifactType.tasks_pdf];
const studentMaterialTypes = [...studentPdfTypes, DbLessonArtifactType.interactive];

const lessonSummaryInclude = {
  artifacts: {
    where: { status: PublicationStatus.published, isActive: true },
    select: { type: true },
  },
} as const;

const studentLessonSummaryInclude = {
  artifacts: {
    where: { status: PublicationStatus.published, isActive: true, type: { in: studentMaterialTypes } },
    select: { type: true },
  },
} as const;

@Injectable()
export class LibraryReadService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ObjectStorageService) private readonly storage: ObjectStorageService,
  ) {}

  sectionDeletionPreview(id: string) {
    return this.prisma.$transaction(async (tx) => (await readSectionForDeletion(tx, id)).preview,
      { isolationLevel: 'RepeatableRead' });
  }

  async getTeacherLibrary(_teacherId: string): Promise<TeacherLibrary> {
    const sections = await this.prisma.section.findMany({
      orderBy: [{ gradeBand: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
      include: {
        lessons: {
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          include: lessonSummaryInclude,
        },
      },
    });

    return {
      gradeBands: gradeBandOrder.map((code) => ({
        code,
        sections: sections.filter((section) => section.gradeBand === code).map(mapLibrarySection),
      })),
    };
  }

  async getStudentLibrary(studentId: string): Promise<StudentLibrary> {
    const grants = await this.prisma.accessGrant.findMany({
      where: { studentId },
      select: { gradeBand: true },
      orderBy: { gradeBand: 'asc' },
    });

    if (grants.length === 0) return { gradeBands: [] };

    const sections = await this.prisma.section.findMany({
      where: {
        status: PublicationStatus.published,
        gradeBand: { in: grants.map((grant) => grant.gradeBand) },
      },
      orderBy: [{ gradeBand: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
      include: {
        lessons: {
          where: { status: PublicationStatus.published },
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          include: studentLessonSummaryInclude,
        },
      },
    });

    return {
      gradeBands: gradeBandOrder
        .filter((code) => grants.some((grant) => grant.gradeBand === code))
        .map((code) => ({
          code,
          sections: sections.filter((section) => section.gradeBand === code).map(mapLibrarySection),
        })),
    };
  }

  async getStudentLesson(studentId: string, lessonId: string): Promise<LessonDetail> {
    const grants = await this.prisma.accessGrant.findMany({
      where: { studentId },
      select: { gradeBand: true },
    });

    if (grants.length === 0) throw this.lessonNotFound();

    const lesson = await this.prisma.lesson.findFirst({
      where: {
        id: lessonId,
        status: PublicationStatus.published,
        section: {
          is: {
            status: PublicationStatus.published,
            gradeBand: { in: grants.map((grant) => grant.gradeBand) },
          },
        },
      },
      include: {
        section: { select: { id: true, gradeBand: true, title: true } },
        artifacts: {
          where: { status: PublicationStatus.published, isActive: true, type: { in: studentMaterialTypes } },
          orderBy: [{ type: 'asc' }, { version: 'desc' }],
          include: {
            asset: { select: { filename: true, contentType: true, sizeBytes: true } },
          },
        },
      },
    });

    if (!lesson) throw this.lessonNotFound();
    return mapLessonDetail(lesson);
  }

  async getTeacherLesson(_teacherId: string, lessonId: string): Promise<TeacherLessonDetail> {
    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId },
      include: {
        section: { select: { id: true, gradeBand: true, title: true } },
        artifacts: {
          orderBy: [{ type: 'asc' }, { version: 'desc' }],
          include: {
            asset: { select: { filename: true, contentType: true, sizeBytes: true } },
          },
        },
      },
    });

    if (!lesson) throw this.lessonNotFound();
    return mapLessonDetail(lesson);
  }

  private async teacherFile(artifactId: string) {
    const artifact = await this.prisma.lessonArtifact.findUnique({
      where: { id: artifactId },
      select: { type: true, asset: { select: pdfFields } },
    });
    if (!artifact) throw this.lessonNotFound();
    return artifact;
  }

  async getTeacherArtifactView(_teacherId: string, artifactId: string): Promise<LessonArtifactViewResult> {
    const { type, asset } = await this.teacherFile(artifactId);
    if (type === 'interactive') {
      return { url: await this.storage.getPresignedGetUrl(asset.objectKey, 300, asset.contentType) };
    }
    return { url: lessonPdfUrl('teacher', artifactId) };
  }

  async getTeacherPdf(artifactId: string) {
    const { type, asset } = await this.teacherFile(artifactId);
    if (type === 'interactive') throw this.lessonNotFound();
    return lessonPdfSource(this.storage, asset);
  }

  async getStudentArtifactView(studentId: string, artifactId: string): Promise<LessonArtifactViewResult> {
    await this.getStudentPdf(studentId, artifactId);
    return { url: lessonPdfUrl('student', artifactId) };
  }

  async getStudentPdf(studentId: string, artifactId: string) {
    const grants = await this.prisma.accessGrant.findMany({
      where: { studentId },
      select: { gradeBand: true },
    });
    if (grants.length === 0) throw this.lessonNotFound();

    const artifact = await this.prisma.lessonArtifact.findFirst({
      where: {
        id: artifactId,
        type: { in: studentPdfTypes },
        status: PublicationStatus.published,
        isActive: true,
        lesson: {
          is: {
            status: PublicationStatus.published,
            section: {
              is: {
                status: PublicationStatus.published,
                gradeBand: { in: grants.map((grant) => grant.gradeBand) },
              },
            },
          },
        },
      },
      select: { asset: { select: pdfFields } },
    });
    if (!artifact) throw this.lessonNotFound();
    return lessonPdfSource(this.storage, artifact.asset);
  }

  async getTeacherInteractive(_teacherId: string, artifactId: string): Promise<InteractiveLessonDocument> {
    const artifact = await this.prisma.lessonArtifact.findFirst({
      where: { id: artifactId, type: DbLessonArtifactType.interactive },
      select: { asset: { select: { objectKey: true, sizeBytes: true, contentHash: true } } },
    });
    if (!artifact) throw this.lessonNotFound();
    return this.interactiveDocument(artifactId, artifact.asset);
  }

  async getStudentInteractive(studentId: string, artifactId: string): Promise<InteractiveLessonDocument> {
    const grants = await this.prisma.accessGrant.findMany({ where: { studentId }, select: { gradeBand: true } });
    if (!grants.length) throw this.lessonNotFound();
    const artifact = await this.prisma.lessonArtifact.findFirst({
      where: {
        id: artifactId, type: DbLessonArtifactType.interactive,
        status: PublicationStatus.published, isActive: true,
        lesson: { is: {
          status: PublicationStatus.published,
          section: { is: { status: PublicationStatus.published, gradeBand: { in: grants.map((grant) => grant.gradeBand) } } },
        } },
      },
      select: { asset: { select: { objectKey: true, sizeBytes: true, contentHash: true } } },
    });
    if (!artifact) throw this.lessonNotFound();
    return this.interactiveDocument(artifactId, artifact.asset);
  }

  private async interactiveDocument(artifactId: string, asset: { objectKey: string; sizeBytes: bigint; contentHash: string | null }): Promise<InteractiveLessonDocument> {
    assertInteractiveSize(Number(asset.sizeBytes));
    const object = await this.storage.getObjectStream(asset.objectKey);
    const bytes = await readInteractiveBytes(object.stream, Number(asset.sizeBytes));
    if (interactiveHash(bytes) !== asset.contentHash) interactivePackageError('Содержимое ZIP изменилось после загрузки.');
    return { artifactId, ...await parseInteractiveArchive(bytes) };
  }

  private lessonNotFound() {
    return new NotFoundException({
      code: 'LESSON_NOT_FOUND',
      message: 'Занятие не найдено.',
    });
  }
}
