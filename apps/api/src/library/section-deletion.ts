import { createHash } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { SectionDeletionPreview } from '@continuum/shared';
import { mapLibrarySection } from './library.mapper';

// Both preview and DELETE use the same ordered rows. A catalog reorder alone does not change the content.
export async function readSectionForDeletion(tx: Prisma.TransactionClient, id: string) {
  const section = await tx.section.findUnique({
    where: { id },
    select: {
      id: true, gradeBand: true, title: true, status: true, description: true, sortOrder: true,
      lessons: {
        orderBy: { id: 'asc' },
        select: {
          id: true, title: true, status: true, description: true, sortOrder: true,
          artifacts: {
            orderBy: { id: 'asc' },
            select: { id: true, type: true, assetId: true, version: true, status: true, isActive: true },
          },
          tasks: {
            orderBy: { id: 'asc' },
            select: { id: true, updatedAt: true, imageAssetId: true, diagramSceneAssetId: true, diagramPreviewAssetId: true },
          },
        },
      },
    },
  });
  if (!section) throw new NotFoundException('Раздел не найден.');
  const { lessons } = section;
  const content = [
    section.id, section.gradeBand, section.title, section.description, section.status,
    lessons.map(row => [row.id, row.title, row.description, row.status, row.artifacts, row.tasks]),
  ];
  const preview: SectionDeletionPreview = {
    revision: createHash('sha256').update(JSON.stringify(content)).digest('hex'),
    versionCount: lessons.reduce((count, row) => count + row.artifacts.length, 0),
    section: mapLibrarySection({
      ...section,
      lessons: lessons.map(row => ({
        ...row, artifacts: row.artifacts.filter(file => file.status === 'published' && file.isActive),
      })),
    }),
  };
  return { preview, lessons };
}
