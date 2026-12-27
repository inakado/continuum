import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SessionRevocationService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  async revoke(userId: string, id: string) {
    // Idempotent even for an already closed session. Never reveal another user's session.
    await this.db.session.deleteMany({ where: { id, userId } });
  }
}
