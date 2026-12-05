import { Body, Controller, Inject, Post, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import {
  FeedbackInputSchema, type FeedbackInput,
} from '@continuum/shared';
import type { AuthRequest } from '../auth/auth.request';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.service';

@Controller('student/feedback')
@UseGuards(RolesGuard)
@Roles(Role.student)
export class StudentFeedbackController {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  @Post()
  async submit(@Req() req: AuthRequest, @Body(new ZodValidationPipe(FeedbackInputSchema)) input: FeedbackInput) {
    const { id: requestId, image, ...content } = input;
    await this.db.feedbackReport.createMany({
      data: [{ ...content, requestId, studentId: req.user.id, image: image ? Buffer.from(image.slice('data:image/png;base64,'.length), 'base64') : null }],
      skipDuplicates: true,
    });
    return { ok: true };
  }
}
