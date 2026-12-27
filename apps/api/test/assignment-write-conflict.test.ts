import 'reflect-metadata';
import { expect, it, vi } from 'vitest';
import type { AssignmentCreate } from '@continuum/shared';
import { AssessmentWorksReadService } from '../src/assessment-works/assessment-works-read.service';
import { AssignmentWriteService, isAssignmentWriteConflict } from '../src/assessment-assignments/assignment-write.service';

it('recognizes only Prisma serialization conflicts, including pg driver adapter errors', () => {
  for (const error of [{ code: 'P2034' }, { code: 'P2010', meta: { code: '40001' } }, { code: 'P2010', meta: { driverAdapterError: { cause: { originalCode: '40001', kind: 'TransactionWriteConflict' } } } }, { cause: { originalCode: '40001', kind: 'TransactionWriteConflict' } }]) expect(isAssignmentWriteConflict(error)).toBe(true);
  for (const error of [null, new Error('40001'), { code: 'P2010' }, { code: 'P2010', meta: { code: '23505' } }, { code: 'P2002' }, { code: 'P2010', meta: { driverAdapterError: { cause: { originalCode: '23505' } } } }]) expect(isAssignmentWriteConflict(error)).toBe(false);
});

it('reads a selected version on the locked connection even when there is no spare connection', async () => {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    assessmentWork: { findFirst: vi.fn().mockResolvedValue({ revision: 2 }) },
    assessmentAssignmentRequest: { findUnique: vi.fn().mockResolvedValue(null) },
    assessmentWorkVersion: { findUnique: vi.fn().mockResolvedValue(null) },
  };
  const db = {
    $transaction: (operation: (client: typeof tx) => Promise<unknown>) => operation(tx),
    assessmentWork: { findFirst: vi.fn().mockRejectedValue(new Error('No spare connection')) },
  };
  const works = new AssessmentWorksReadService(db as never);
  const service = new AssignmentWriteService(db as never, works, {} as never, {} as never);
  const input: AssignmentCreate = { requestId: 'request', selection: { kind: 'version', number: 1 }, classes: [{ id: 'group', rosterHash: 'a'.repeat(64) }] };
  await expect(service.assign('teacher', 'work', input)).rejects.toMatchObject({ status: 404, message: 'Версия работы не найдена.' });
  expect(tx.assessmentWorkVersion.findUnique).toHaveBeenCalledWith({ where: { workId_number: { workId: 'work', number: 1 } } });
  expect(db.assessmentWork.findFirst).not.toHaveBeenCalled();
});

it('retries rolled-back assignments but preserves business conflicts and returns 409 on exhaustion', async () => {
  const transaction = vi.fn().mockRejectedValueOnce({ cause: { originalCode: '40001' } }).mockResolvedValueOnce({ addedCount: 1 });
  const service = new AssignmentWriteService({ $transaction: transaction } as never, {} as never, {} as never, {} as never);
  const input = { requestId: 'request' } as never;
  await expect(service.assign('teacher', 'work', input)).resolves.toEqual({ addedCount: 1 });
  expect(transaction).toHaveBeenCalledTimes(2);
  const businessError = { status: 409, message: 'roster changed' };
  transaction.mockReset().mockRejectedValue(businessError);
  await expect(service.assign('teacher', 'work', input)).rejects.toBe(businessError);
  expect(transaction).toHaveBeenCalledTimes(1);
  transaction.mockReset().mockRejectedValue({ code: 'P2034' });
  await expect(service.assign('teacher', 'work', input)).rejects.toMatchObject({ status: 409 });
  expect(transaction).toHaveBeenCalledTimes(5);
});
