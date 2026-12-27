import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { DeleteLibraryInput, DeleteLibrarySectionInput } from '@continuum/shared';
import { PrismaService } from '../prisma/prisma.service';
import { LibraryAssetCleanupService } from './library-asset-cleanup.service';
import { lockSectionLessons, lockSectionOrder } from './library-order.service';
import { readSectionForDeletion } from './section-deletion';

const changed = () => new ConflictException({ code: 'LIBRARY_CONTENT_CHANGED', message: 'Содержимое изменилось. Проверьте материалы.' });

@Injectable()
export class LibraryDeleteService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService, @Inject(LibraryAssetCleanupService) private readonly cleanup: LibraryAssetCleanupService) {}
  private matches(actual: string[], input: DeleteLibraryInput) {
    const expected = new Set(input.expectedIds);
    if (actual.length !== expected.size || actual.some((id) => !expected.has(id))) {
      throw changed();
    }
  }
  private async lesson(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM lessons WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.lesson.findFirst({ where: { id }, include: { artifacts: true, tasks: true } });
    if (!row) throw new NotFoundException('Занятие не найдено.');
    return row;
  }
  private async assets(tx: Prisma.TransactionClient, ids: string[]) {
    const orphaned = await tx.asset.findMany({ where: { id: { in: [...new Set(ids)] }, lessonArtifacts: { none: {} }, taskImages: { none: {} }, taskDiagramScenes: { none: {} }, taskDiagramPreviews: { none: {} } }, select: { id: true, objectKey: true } });
    if (!orphaned.length) return;
    await tx.libraryAssetDeletion.createMany({ data: orphaned.map(({ objectKey }) => ({ objectKey })), skipDuplicates: true });
    await tx.asset.deleteMany({ where: { id: { in: orphaned.map((row) => row.id) } } });
  }
  private lessonAssets(row: { artifacts: { assetId: string }[]; tasks: { imageAssetId: string | null; diagramSceneAssetId: string | null; diagramPreviewAssetId: string | null }[] }) {
    return [...row.artifacts.map((file) => file.assetId), ...row.tasks.flatMap((task) => [task.imageAssetId, task.diagramSceneAssetId, task.diagramPreviewAssetId].filter((id): id is string => id !== null))];
  }
  async pdf(_teacherId: string, id: string, type: 'pdf' | 'tasks_pdf', input: DeleteLibraryInput) {
    await this.db.$transaction(async (tx) => {
      const lesson = await this.lesson(tx, id);
      const artifacts = lesson.artifacts.filter((file) => file.type === type);
      this.matches(artifacts.map((file) => file.id), input);
      await tx.lessonArtifact.deleteMany({ where: { lessonId: id, type } });
      await this.assets(tx, artifacts.map((file) => file.assetId));
    });
    this.cleanup.kick();
    return { id };
  }
  async removeLesson(_teacherId: string, id: string, input: DeleteLibraryInput) {
    const parent = await this.db.lesson.findFirst({ where: { id }, select: { sectionId: true } });
    if (!parent) throw new NotFoundException('Занятие не найдено.');
    await this.db.$transaction(async (tx) => {
      await lockSectionLessons(tx, parent.sectionId);
      const row = await this.lesson(tx, id);
      this.matches(row.artifacts.map((file) => file.id), input);
      await tx.lesson.delete({ where: { id } });
      await this.assets(tx, this.lessonAssets(row));
    });
    this.cleanup.kick();
    return { id };
  }
  async section(_teacherId: string, id: string, input: DeleteLibrarySectionInput) {
    const parent = await this.db.section.findFirst({ where: { id }, select: { gradeBand: true } });
    if (!parent) throw new NotFoundException('Раздел не найден.');
    await this.db.$transaction(async (tx) => {
      await lockSectionOrder(tx, parent.gradeBand);
      await lockSectionLessons(tx, id);
      // Upload, publication and removal share the lesson lock. Read only after all locks are acquired.
      await tx.$queryRaw`SELECT id FROM lessons WHERE section_id = ${id}::uuid ORDER BY id FOR UPDATE`;
      const { preview, lessons } = await readSectionForDeletion(tx, id);
      this.matches(lessons.map((row) => row.id), input);
      if (input.expectedRevision !== preview.revision) throw changed();
      const assets = lessons.flatMap((lesson) => this.lessonAssets(lesson));
      await tx.lesson.deleteMany({ where: { sectionId: id } });
      await tx.section.delete({ where: { id } });
      await this.assets(tx, assets);
    }, { timeout: 15000 });
    this.cleanup.kick();
    return { id };
  }
}
