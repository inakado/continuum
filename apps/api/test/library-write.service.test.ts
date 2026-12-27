import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { LibraryWriteService } from '../src/library/library-write.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import type { ObjectStorageService } from '../src/infra/storage/object-storage.service';

const teacherId = '123e4567-e89b-12d3-a456-426614174001';
const studentId = '123e4567-e89b-12d3-a456-426614174000';
const sectionId = '123e4567-e89b-12d3-a456-426614174002';

const makePrisma = () => ({
  section: {
    findFirst: vi.fn(),
    aggregate: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  lesson: {
    findFirst: vi.fn(),
    aggregate: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  user: { findFirst: vi.fn() },
  accessGrant: { deleteMany: vi.fn(), upsert: vi.fn() },
});

describe('LibraryWriteService', () => {
  it('does not create a lesson in a missing section', async () => {
    const prisma = makePrisma();
    prisma.section.findFirst.mockResolvedValue(null);
    const service = new LibraryWriteService(prisma as unknown as PrismaService);

    await expect(
      service.createLesson(teacherId, { sectionId, title: 'Кинематика' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.section.findFirst).toHaveBeenCalledWith({
      where: { id: sectionId },
      select: { id: true },
    });
    expect(prisma.lesson.create).not.toHaveBeenCalled();
  });

  it('rejects mismatched upload length before reading or storing a file', async () => {
    const prisma = makePrisma();
    const storage = { putObject: vi.fn() };
    const service = new LibraryWriteService(
      prisma as unknown as PrismaService,
      storage as unknown as ObjectStorageService,
    );

    await expect(service.uploadArtifact(teacherId, sectionId, {
      type: 'pdf', filename: 'Конспект.pdf', contentType: 'application/pdf', sizeBytes: 42,
    }, '41', Readable.from(['%PDF-']))).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.lesson.findFirst).not.toHaveBeenCalled();
    expect(storage.putObject).not.toHaveBeenCalled();
  });

  it('does not store a file for a missing lesson', async () => {
    const prisma = makePrisma();
    prisma.lesson.findFirst.mockResolvedValue(null);
    const storage = { putObject: vi.fn() };
    const service = new LibraryWriteService(
      prisma as unknown as PrismaService,
      storage as unknown as ObjectStorageService,
    );

    await expect(service.uploadArtifact(teacherId, sectionId, {
      type: 'pdf', filename: 'Конспект.pdf', contentType: 'application/pdf', sizeBytes: 5,
    }, '5', Readable.from(['%PDF-']))).rejects.toBeInstanceOf(NotFoundException);
    expect(storage.putObject).not.toHaveBeenCalled();
  });

  it('requires the parent section to be published first', async () => {
    const prisma = makePrisma();
    prisma.lesson.findFirst.mockResolvedValue({
      id: 'lesson-1',
      section: { status: 'draft' },
    });
    const service = new LibraryWriteService(prisma as unknown as PrismaService);

    await expect(service.publishLesson(teacherId, 'lesson-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.lesson.update).not.toHaveBeenCalled();
  });

  it('does not grant access to a missing or inactive student', async () => {
    const prisma = makePrisma();
    prisma.user.findFirst.mockResolvedValue(null);
    const service = new LibraryWriteService(prisma as unknown as PrismaService);

    await expect(
      service.setAccessGrant(teacherId, {
        studentId,
        gradeBand: 'grade_8',
        enabled: true,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.accessGrant.upsert).not.toHaveBeenCalled();
  });

  it('upserts an idempotent grade access grant for a managed student', async () => {
    const prisma = makePrisma();
    prisma.user.findFirst.mockResolvedValue({ id: studentId });
    prisma.accessGrant.upsert.mockResolvedValue({
      id: 'grant-1',
      studentId,
      gradeBand: 'grade_8',
      grantedById: teacherId,
      grantedAt: new Date('2026-09-23T00:00:00.000Z'),
    });
    const service = new LibraryWriteService(prisma as unknown as PrismaService);

    await expect(
      service.setAccessGrant(teacherId, {
        studentId,
        gradeBand: 'grade_8',
        enabled: true,
      }),
    ).resolves.toEqual({
      grant: {
        studentId,
        gradeBand: 'grade_8',
        grantedAt: '2026-09-23T00:00:00.000Z',
      },
    });
    expect(prisma.accessGrant.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { studentId_gradeBand: { studentId, gradeBand: 'grade_8' } },
      }),
    );
  });
});

describe('uncertain upload transaction outcome', () => {
  const input = { type: 'pdf', filename: 'lesson.pdf', contentType: 'application/pdf', sizeBytes: 5 } as const;
  function setup(outcome: 'committed' | 'rolled back' | 'unknown') {
    const prisma = makePrisma();
    prisma.lesson.findFirst.mockResolvedValue({ id: sectionId });
    const lost = new Error('transaction acknowledgement lost');
    const asset = { findUnique: vi.fn().mockResolvedValue(outcome === 'committed' ? { id: 'live' } : null) };
    const queue = { createMany: vi.fn() };
    const lock = vi.fn().mockResolvedValue([{ id: sectionId }]);
    const database = {
      ...prisma, libraryAssetDeletion: queue,
      $transaction: vi.fn().mockRejectedValueOnce(lost).mockImplementation(async read => {
        if (outcome === 'unknown') throw new Error('offline');
        return read({ $queryRaw: lock, asset });
      }),
    };
    const storage = {
      putObject: vi.fn(),
      getObjectMeta: vi.fn().mockResolvedValue({ exists: true, contentType: input.contentType, contentLength: 5 }),
      getObjectStream: vi.fn().mockResolvedValue({ stream: Readable.from(['%PDF-']) }),
      deleteObject: vi.fn().mockResolvedValue(undefined),
    };
    const service = new LibraryWriteService(database as unknown as PrismaService, storage as unknown as ObjectStorageService);
    const upload = () => service.uploadArtifact(teacherId, sectionId, input, '5', Readable.from(['%PDF-']));
    return { storage, asset, lock, queue, upload, lost };
  }

  it.each(['committed', 'unknown'] as const)('does not remove a possibly referenced file when the outcome is %s', async outcome => {
    const { storage, queue, upload, lost } = setup(outcome);
    await expect(upload()).rejects.toBe(lost);
    expect(storage.deleteObject).not.toHaveBeenCalled();
    expect(queue.createMany).not.toHaveBeenCalled();
  });
  it('checks the exact uploaded key after waiting for the lesson lock, then removes a confirmed orphan', async () => {
    const { storage, asset, lock, upload, lost } = setup('rolled back');
    await expect(upload()).rejects.toBe(lost);
    const { key } = storage.putObject.mock.calls[0][0];
    expect(lock).toHaveBeenCalledWith(expect.anything(), sectionId);
    expect(lock.mock.invocationCallOrder[0]).toBeLessThan(asset.findUnique.mock.invocationCallOrder[0]);
    expect(asset.findUnique).toHaveBeenCalledWith({ where: { objectKey: key }, select: { id: true } });
    expect(storage.deleteObject).toHaveBeenCalledWith(key);
  });
  it('schedules a retry when storage fails to remove an orphan', async () => {
    const { storage, queue, upload, lost } = setup('rolled back');
    storage.deleteObject.mockRejectedValueOnce(new Error('offline'));
    await expect(upload()).rejects.toBe(lost);
    const { key } = storage.putObject.mock.calls[0][0];
    expect(queue.createMany).toHaveBeenCalledWith({ data: [{ objectKey: key }], skipDuplicates: true });
  });
  it('marks new files as private and non-cacheable even on direct storage reads', async () => {
    const { storage, upload, lost } = setup('rolled back');
    await expect(upload()).rejects.toBe(lost);
    expect(storage.putObject).toHaveBeenCalledWith(expect.objectContaining({ cacheControl: 'private, no-store' }));
  });
});
