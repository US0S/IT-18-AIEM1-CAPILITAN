import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import {
  ensureBootstrapAdminAccount,
  upsertBootstrapAdmin,
} from './admin-bootstrap';

@Injectable()
export class AdminBootstrapService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit() {
    if (
      this.config.get<string>('NODE_ENV', 'development') !== 'development' ||
      this.config.get<string>('BOOTSTRAP_ADMIN_ON_STARTUP')?.toLowerCase() !==
        'true'
    ) {
      return;
    }

    const email = this.config
      .get<string>('BOOTSTRAP_ADMIN_EMAIL')
      ?.trim()
      .toLowerCase();
    const password = this.config.get<string>('BOOTSTRAP_ADMIN_PASSWORD');
    if (!email || !password || password.length < 12) {
      throw new Error(
        'Development admin startup bootstrap requires BOOTSTRAP_ADMIN_EMAIL and a 12+ character BOOTSTRAP_ADMIN_PASSWORD',
      );
    }

    await this.prisma.$connect();
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, role: true, isActive: true },
    });
    if (existing) {
      if (existing.role.toLowerCase() !== 'admin' || !existing.isActive) {
        throw new Error(
          'The configured bootstrap identity exists but is not an active administrator; run the explicit admin bootstrap script to synchronize it',
        );
      }
      await this.prisma.$transaction((tx) =>
        ensureBootstrapAdminAccount(tx, existing.id),
      );
      return;
    }

    const fullName =
      this.config.get<string>('BOOTSTRAP_ADMIN_NAME')?.trim() ||
      'Administrator';
    await this.prisma.$transaction((tx) =>
      upsertBootstrapAdmin(tx, { email, fullName, password }),
    );
  }
}
