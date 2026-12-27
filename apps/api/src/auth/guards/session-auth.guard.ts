import {
  HttpException,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { AuthService as BetterAuthService } from '@thallesp/nestjs-better-auth';
import { fromNodeHeaders } from 'better-auth/node';
import { PrismaService } from '../../prisma/prisma.service';
import type { ContinuumBetterAuth } from '../better-auth.factory';
import { ALLOW_ANONYMOUS_KEY } from '../decorators/allow-anonymous.decorator';
import type { AuthUser } from '../auth.types';
import type { AuthRequest } from '../auth.request';
import { assertWriteOrigin } from '../../common/assert-write-origin';
import { REVIEWER_SCOPE, ReviewerAuthService } from '../../reviewer/reviewer-auth.service';
import { EXPECTED_USER_HEADER, type ReviewerScope } from '@continuum/shared';
import { writeOwnerError } from '../write-owner';

const isRole = (value: unknown): value is Role =>
  value === Role.admin || value === Role.teacher || value === Role.student;

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(BetterAuthService)
    private readonly betterAuth: BetterAuthService<ContinuumBetterAuth>,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ReviewerAuthService) private readonly reviewerAuth: ReviewerAuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const reviewerScope = this.reflector.getAllAndOverride<ReviewerScope>(REVIEWER_SCOPE, [context.getHandler(), context.getClass()]);
    if (reviewerScope) return this.reviewerAuth.authenticate(context.switchToHttp().getRequest(), reviewerScope);
    const allowAnonymous = this.reflector.getAllAndOverride<boolean>(ALLOW_ANONYMOUS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (allowAnonymous) return true;

    const request = context.switchToHttp().getRequest<AuthRequest & { session?: ContinuumBetterAuth['$Infer']['Session'] }>();
    const session = await this.betterAuth.api.getSession({
      headers: fromNodeHeaders(request.headers ?? {}),
    });

    if (!session) {
      throw new UnauthorizedException({
        code: 'AUTH_REQUIRED',
        message: 'Требуется вход.',
      });
    }

    const { user } = session;
    const login = user.username;
    if (typeof user.id !== 'string' || typeof login !== 'string' || !isRole(user.role)) {
      throw new UnauthorizedException({
        code: 'SESSION_INVALID',
        message: 'Не удалось проверить учётную запись.',
      });
    }

    if (user.isActive !== true) {
      await this.prisma.session.deleteMany({ where: { userId: user.id } });
      throw new UnauthorizedException({
        code: 'SESSION_REVOKED',
        message: 'Сессия завершена. Войдите снова.',
      });
    }

    const writing = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method);
    if (writing) assertWriteOrigin(request);
    // Optional for reads such as the student's background availability check.
    const expected = request.headers[EXPECTED_USER_HEADER];
    if (writing || expected !== undefined) {
      const error = writeOwnerError(expected, user.id);
      if (error) throw new HttpException(error.body, error.status);
    }

    const principal: AuthUser = { id: user.id, login, role: user.role };
    request.session = session;
    request.user = principal;
    return true;
  }
}
