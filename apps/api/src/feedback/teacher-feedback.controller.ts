import { Body, Controller, Get, Header, Inject, NotFoundException, Param, Patch, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import {
  FeedbackChangeSchema, ResourceIdParamsSchema,
  type FeedbackChange, type ResourceIdParams,
} from '@continuum/shared';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.service';

@Controller('teacher/feedback')
@UseGuards(RolesGuard)
@Roles(Role.teacher)
export class TeacherFeedbackController {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  @Get('unread')
  @Header('Cache-Control', 'private, no-store')
  async unread() {
    return { count: await this.db.feedbackReport.count({ where: { read: false, completed: false } }) };
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async list() {
    const rows = await this.db.feedbackReport.findMany({
      select: { id: true, comment: true, category: true, context: true, createdAt: true, read: true, completed: true, student: { select: { name: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(({ createdAt, read, completed, student, ...content }) => ({
      ...content, created: createdAt.getTime(), student: student.name, status: completed ? 'Выполнено' : read ? 'Прочитано' : 'Новое',
    }));
  }

  @Get(':id/image')
  @Header('Cache-Control', 'private, no-store')
  async image(@Param(new ZodValidationPipe(ResourceIdParamsSchema)) { id }: ResourceIdParams) {
    const row = await this.db.feedbackReport.findUnique({ where: { id }, select: { image: true } });
    if (!row) throw new NotFoundException();
    return { image: row.image ? 'data:image/png;base64,' + Buffer.from(row.image).toString('base64') : null };
  }

  @Patch(':id')
  async update(@Param(new ZodValidationPipe(ResourceIdParamsSchema)) { id }: ResourceIdParams,
    @Body(new ZodValidationPipe(FeedbackChangeSchema)) change: FeedbackChange) {
    const data = change.action === 'classify' ? { category: change.category } :
      change.action === 'complete' ? { completed: true, read: true } : { read: true };
    const result = await this.db.feedbackReport.updateMany({ where: { id }, data });
    if (!result.count) throw new NotFoundException();
    return { ok: true };
  }
}
