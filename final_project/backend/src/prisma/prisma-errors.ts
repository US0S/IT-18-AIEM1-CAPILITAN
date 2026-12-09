import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';

export function throwPrismaError(error: unknown, resource: string): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case 'P2002':
        throw new ConflictException(
          `${resource} conflicts with an existing record`,
        );
      case 'P2003':
        throw new BadRequestException('A referenced record does not exist');
      case 'P2004':
      case 'P2005':
      case 'P2006':
      case 'P2007':
      case 'P2011':
      case 'P2012':
      case 'P2013':
      case 'P2014':
      case 'P2020':
        throw new BadRequestException(
          'The request violates a database constraint',
        );
      case 'P2000':
        throw new BadRequestException(
          'A provided value exceeds the allowed size',
        );
      case 'P2025':
        throw new NotFoundException(`${resource} was not found`);
      case 'P2034':
        throw new ConflictException(
          'The record changed concurrently; please retry',
        );
    }
  }

  throw error;
}
