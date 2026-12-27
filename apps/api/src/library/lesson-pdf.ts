import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { BadGatewayException, NotFoundException } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Asset } from '@prisma/client';
import type { ObjectStorageService, ObjectStreamOptions } from '../infra/storage/object-storage.service';
import { isProductionEnvironment, resolvePublicOrigin } from '../runtime/environment';

export const pdfFields = { objectKey: true, contentType: true, sizeBytes: true, filename: true } as const;

export function lessonPdfUrl(role: 'student' | 'teacher', id: string) {
  const prefix = isProductionEnvironment() ? '/api' : '';
  return `${resolvePublicOrigin()}${prefix}/${role}/library/artifacts/${id}/content`;
}

export function lessonPdfSource(storage: ObjectStorageService, asset: Pick<Asset, keyof typeof pdfFields>) {
  const size = Number(asset.sizeBytes);
  if (asset.contentType !== 'application/pdf' || !Number.isSafeInteger(size) || size <= 0) {
    throw new NotFoundException('Файл не найден.');
  }
  return {
    size, filename: asset.filename,
    async checkMetadata() {
      const meta = await storage.getObjectMeta(asset.objectKey);
      if (!meta.exists) throw new NotFoundException('Файл не найден.');
      if (meta.contentLength !== size) throw new BadGatewayException('Размер файла не совпадает.');
    },
    read: (options: ObjectStreamOptions) => storage.getObjectStream(asset.objectKey, options),
  };
}

// Ignore unsupported units and multi-part requests. An unsatisfiable byte interval returns 416.
export function pdfRange(header: string | undefined, size: number) {
  if (!header || !/^bytes=/i.test(header) || header.includes(',')) return undefined;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start > end ? null : { start, end };
}

function setPdfHeaders(response: Response, length: number, name: string) {
  const filename = encodeURIComponent(name.replace(/[/\\]/g, '_')).replace(/['()*]/g, value =>
    '%' + value.charCodeAt(0).toString(16).toUpperCase());
  response.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="lesson.pdf"; filename*=UTF-8''${filename}`,
    'Content-Length': String(length),
    'X-Content-Type-Options': 'nosniff',
    'X-Accel-Buffering': 'no',
  });
}

export async function sendLessonPdf(request: Request, response: Response, file: ReturnType<typeof lessonPdfSource>) {
  const { size, filename } = file;
  response.set({ 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store' });
  if (request.method === 'HEAD') {
    await file.checkMetadata();
    setPdfHeaders(response, size, filename);
    response.end();
    return;
  }
  // We issue no validators, so If-Range always falls back to a complete authorized response.
  const range = request.headers['if-range'] ? undefined : pdfRange(request.headers.range, size);
  if (range === null) {
    response.status(416).set('Content-Range', `bytes */${size}`).end();
    return;
  }
  const length = range ? range.end - range.start + 1 : size;
  const contentRange = range && `bytes ${range.start}-${range.end}/${size}`;
  if (response.destroyed) return;
  const controller = new AbortController();
  const stop = () => controller.abort();
  response.once('close', stop);
  try {
    const object = await file.read({ range, signal: controller.signal });
    const stream = object.stream instanceof Readable ? object.stream : Readable.from(object.stream);
    if (controller.signal.aborted) { stream.destroy(); return; }
    if (object.contentLength !== length || object.contentRange !== contentRange) {
      stream.destroy();
      throw new BadGatewayException('Хранилище вернуло неполный файл.');
    }
    setPdfHeaders(response, length, filename);
    if (contentRange) response.status(206).set('Content-Range', contentRange);
    await pipeline(stream, response);
  } catch (error) {
    if (!response.destroyed) throw error;
  } finally {
    response.off('close', stop);
  }
}
