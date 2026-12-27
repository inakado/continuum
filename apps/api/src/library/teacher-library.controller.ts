import { Body, Controller, Delete, Get, Header, Headers, Inject, Param, Patch, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { sendLessonPdf } from './lesson-pdf';
import {
  CreateLessonInputSchema,
  CreateSectionInputSchema,
  ResourceIdParamsSchema,
  SetAccessGrantInputSchema,
  UpdateLessonInputSchema,
  UpdateSectionInputSchema,
  type CreateLessonInput,
  type CreateSectionInput,
  UploadLessonArtifactQuerySchema,
  type UploadLessonArtifactQuery,
  type ResourceIdParams,
  type SetAccessGrantInput,
  type UpdateLessonInput,
  type UpdateSectionInput,
  DeleteLibraryInputSchema, DeleteLibraryPdfParamsSchema, type DeleteLibraryInput,
  DeleteLibrarySectionInputSchema, type DeleteLibrarySectionInput,
  ReorderLibraryInputSchema, ReorderSectionsInputSchema, type ReorderLibraryInput, type ReorderSectionsInput,
} from '@continuum/shared';
import { Role } from '@prisma/client';
import type { AuthRequest } from '../auth/auth.request';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { LibraryReadService } from './library-read.service';
import { LibraryWriteService } from './library-write.service';
import { LibraryDeleteService } from './library-delete.service';
import { LibraryOrderService } from './library-order.service';
import { assertWriteOrigin } from '../common/assert-write-origin';

@Controller('teacher/library')
@UseGuards(RolesGuard)
@Roles(Role.teacher)
export class TeacherLibraryController {
  constructor(
    @Inject(LibraryReadService) private readonly reads: LibraryReadService,
    @Inject(LibraryWriteService) private readonly writes: LibraryWriteService,
    @Inject(LibraryDeleteService) private readonly deletes: LibraryDeleteService,
    @Inject(LibraryOrderService) private readonly order: LibraryOrderService,
  ) {}

  @Put('sections/order')
  reorderSections(@Req() request: AuthRequest, @Body(new ZodValidationPipe(ReorderSectionsInputSchema)) input: ReorderSectionsInput) {
    assertWriteOrigin(request); return this.order.sections(input);
  }

  @Put('sections/:id/lessons/order')
  reorderLessons(@Req() request: AuthRequest, @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams, @Body(new ZodValidationPipe(ReorderLibraryInputSchema)) input: ReorderLibraryInput) {
    assertWriteOrigin(request); return this.order.lessons(params.id, input);
  }

  @Get('sections/:id/deletion-preview')
  @Header('Cache-Control', 'private, no-store')
  sectionDeletionPreview(@Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams) {
    return this.reads.sectionDeletionPreview(params.id);
  }

  @Delete('sections/:id')
  deleteSection(@Req() request: AuthRequest, @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams,
    @Body(new ZodValidationPipe(DeleteLibrarySectionInputSchema)) input: DeleteLibrarySectionInput) {
    assertWriteOrigin(request); return this.deletes.section(request.user.id, params.id, input);
  }
  @Delete('lessons/:id')
  deleteLesson(@Req() request: AuthRequest, @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams, @Body(new ZodValidationPipe(DeleteLibraryInputSchema)) input: DeleteLibraryInput) {
    assertWriteOrigin(request); return this.deletes.removeLesson(request.user.id, params.id, input);
  }
  @Delete('lessons/:id/artifacts/:type')
  deletePdf(@Req() request: AuthRequest, @Param(new ZodValidationPipe(DeleteLibraryPdfParamsSchema)) params: ResourceIdParams & { type: 'pdf' | 'tasks_pdf' }, @Body(new ZodValidationPipe(DeleteLibraryInputSchema)) input: DeleteLibraryInput) {
    assertWriteOrigin(request); return this.deletes.pdf(request.user.id, params.id, params.type, input);
  }

  @Get()
  getLibrary(@Req() request: AuthRequest) {
    return this.reads.getTeacherLibrary(request.user.id);
  }

  @Get('lessons/:id')
  getLesson(
    @Req() request: AuthRequest,
    @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams,
  ) {
    return this.reads.getTeacherLesson(request.user.id, params.id);
  }

  @Post('sections')
  createSection(
    @Req() request: AuthRequest,
    @Body(new ZodValidationPipe(CreateSectionInputSchema)) input: CreateSectionInput,
  ) {
    return this.writes.createSection(request.user.id, input);
  }

  @Patch('sections/:id')
  updateSection(
    @Req() request: AuthRequest,
    @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams,
    @Body(new ZodValidationPipe(UpdateSectionInputSchema)) input: UpdateSectionInput,
  ) {
    return this.writes.updateSection(request.user.id, params.id, input);
  }

  @Patch('sections/:id/publish')
  publishSection(
    @Req() request: AuthRequest,
    @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams,
  ) {
    return this.writes.publishSection(request.user.id, params.id);
  }

  @Post('lessons')
  createLesson(
    @Req() request: AuthRequest,
    @Body(new ZodValidationPipe(CreateLessonInputSchema)) input: CreateLessonInput,
  ) {
    return this.writes.createLesson(request.user.id, input);
  }

  @Patch('lessons/:id')
  updateLesson(
    @Req() request: AuthRequest,
    @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams,
    @Body(new ZodValidationPipe(UpdateLessonInputSchema)) input: UpdateLessonInput,
  ) {
    return this.writes.updateLesson(request.user.id, params.id, input);
  }

  @Put('lessons/:id/artifacts/upload')
  uploadArtifact(
    @Req() request: AuthRequest,
    @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams,
    @Query(new ZodValidationPipe(UploadLessonArtifactQuerySchema)) input: UploadLessonArtifactQuery,
    @Headers('content-type') contentType: string | undefined,
    @Headers('content-length') contentLength: string | undefined,
  ) {
    assertWriteOrigin(request);
    return this.writes.uploadArtifact(request.user.id, params.id, {
      ...input,
      contentType: contentType ?? '',
    }, contentLength, request);
  }

  @Get('artifacts/:id/content')
  async getPdfContent(
    @Req() request: AuthRequest,
    @Res() response: Response,
    @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams,
  ) {
    const file = await this.reads.getTeacherPdf(params.id);
    return sendLessonPdf(request, response, file);
  }

  @Get('artifacts/:id/view')
  @Header('Cache-Control', 'private, no-store')
  getArtifactView(
    @Req() request: AuthRequest,
    @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams,
  ) {
    return this.reads.getTeacherArtifactView(request.user.id, params.id);
  }

  @Patch('lessons/:id/publish')
  publishLesson(
    @Req() request: AuthRequest,
    @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams,
  ) {
    assertWriteOrigin(request);
    return this.writes.publishLesson(request.user.id, params.id);
  }

  @Get('artifacts/:id/interactive')
  @Header('Cache-Control', 'no-store')
  getInteractive(@Req() request: AuthRequest, @Param(new ZodValidationPipe(ResourceIdParamsSchema)) params: ResourceIdParams) {
    return this.reads.getTeacherInteractive(request.user.id, params.id);
  }

  @Put('access-grants')
  setAccessGrant(
    @Req() request: AuthRequest,
    @Body(new ZodValidationPipe(SetAccessGrantInputSchema)) input: SetAccessGrantInput,
  ) {
    return this.writes.setAccessGrant(request.user.id, input);
  }
}
