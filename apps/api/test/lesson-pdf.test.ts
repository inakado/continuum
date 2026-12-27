import { Readable } from 'node:stream';
import express from 'express';
import request from 'supertest';
import { BadGatewayException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { lessonPdfUrl, pdfRange, sendLessonPdf } from '../src/library/lesson-pdf';

describe('PDF request handling', () => {
  it('does not stream a full object if storage ignored the approved range', async () => {
    const stream = Readable.from([Buffer.from('whole')]);
    const app = express();
    app.get('/pdf', async (req, res) => {
      try {
        await sendLessonPdf(req, res, {
          size: 5, filename: 'file.pdf', checkMetadata: async () => {},
          read: async () => ({ stream, contentLength: 5 }),
        });
      } catch (error) {
        if (!(error instanceof BadGatewayException)) throw error;
        res.status(error.getStatus()).end();
      }
    });
    const response = await request(app).get('/pdf').set('Range', 'bytes=0-1');
    expect(response.status).toBe(502);
    expect(response.text).toBe('');
    expect(stream.destroyed).toBe(true);
  });

  it('uses the public API prefix behind the production reverse proxy', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('BETTER_AUTH_URL', 'https://app.example.test/');
    try {
      expect(lessonPdfUrl('student', 'id')).toBe('https://app.example.test/api/student/library/artifacts/id/content');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('selects only the requested bytes, clamping over-long ends and suffixes', () => {
    expect(pdfRange('bytes=0-0', 10)).toEqual({ start: 0, end: 0 });
    expect(pdfRange('BYTES=2-', 10)).toEqual({ start: 2, end: 9 });
    expect(pdfRange('bytes=4-9999999999999999999999999999', 10)).toEqual({ start: 4, end: 9 });
    expect(pdfRange('bytes=-2', 10)).toEqual({ start: 8, end: 9 });
    expect(pdfRange('bytes=-20', 10)).toEqual({ start: 0, end: 9 });
  });

  it('distinguishes unsatisfiable ranges from ignored units and multi-part requests', () => {
    for (const header of ['bytes=10-', 'bytes=9-8', 'bytes=-0', 'bytes=-', 'bytes=a-b', 'bytes=999999999999999999999999-']) {
      expect(pdfRange(header, 10)).toBeNull();
    }
    for (const header of [undefined, 'items=0-2', 'bytes=0-1,5-6']) expect(pdfRange(header, 10)).toBeUndefined();
  });
});
