import { Controller, Get, Header, Inject, Param, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { sendLessonPdf } from './lesson-pdf';
import { ResourceIdParamsSchema, type ResourceIdParams } from '@continuum/shared';
import { Role } from '@prisma/client';
import type { AuthRequest } from '../auth/auth.request';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { LibraryReadService } from './library-read.service';

@Controller('student/library')
@UseGuards(RolesGuard)
@Roles(Role.student)
export class StudentLibraryController {
  constructor(@Inject(LibraryReadService) private readonly reads: LibraryReadService) {}

  @Get()
  getLibrary(@Req() request: AuthRequest) {
    return this.reads.getStudentLibrary(request.user.id);
  }

  @Get('lessons/:id')
  getLesson(
    @Req() request: AuthRequest,
    @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams,
  ) {
    return this.reads.getStudentLesson(request.user.id, params.id);
  }

  @Get('artifacts/:id/content')
  async getPdfContent(
    @Req() request: AuthRequest,
    @Res() response: Response,
    @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams,
  ) {
    const file = await this.reads.getStudentPdf(request.user.id, params.id);
    return sendLessonPdf(request, response, file);
  }

  @Get('artifacts/:id/view')
  @Header('Cache-Control', 'private, no-store')
  getArtifactView(
    @Req() request: AuthRequest,
    @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams,
  ) {
    return this.reads.getStudentArtifactView(request.user.id, params.id);
  }

  @Get('artifacts/:id/interactive')
  @Header('Cache-Control', 'no-store')
  getInteractive(@Req() request: AuthRequest, @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams) {
    return this.reads.getStudentInteractive(request.user.id, params.id);
  }
}
