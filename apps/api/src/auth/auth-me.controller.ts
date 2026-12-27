import { Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Req } from '@nestjs/common';
import { SessionRevocationService } from './session-revocation.service';
import type { AuthRequest } from './auth.request';

@Controller('me')
export class AuthMeController {
  constructor(@Inject(SessionRevocationService) private readonly sessions: SessionRevocationService) {}

  @Delete('sessions/:id')
  @HttpCode(204)
  async revokeSession(@Req() request: AuthRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.sessions.revoke(request.user.id, id);
  }

  @Get()
  getMe(@Req() request: AuthRequest) {
    return { user: request.user };
  }
}
