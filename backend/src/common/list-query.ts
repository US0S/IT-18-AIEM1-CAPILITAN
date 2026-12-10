import { BadRequestException } from '@nestjs/common';

export interface ListQuery {
  page?: string;
  limit?: string;
  search?: string;
  type?: string;
  status?: string;
  scope?: string;
  role?: string;
  entityType?: string;
  action?: string;
}

export interface ListPage<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export function hasListQuery(query: ListQuery) {
  return Object.values(query).some(
    (value) => value !== undefined && value.trim() !== '',
  );
}

export function normalizeListQuery(query: ListQuery) {
  const page = parsePositiveInteger(query.page, 1, 'page');
  const limit = parsePositiveInteger(query.limit, 15, 'limit');
  if (limit > 100) {
    throw new BadRequestException('limit cannot be greater than 100');
  }
  return {
    page,
    limit,
    skip: (page - 1) * limit,
    search: query.search?.trim() || '',
  };
}

export function listPage<T>(
  items: T[],
  total: number,
  page: number,
  limit: number,
): ListPage<T> {
  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

function parsePositiveInteger(
  value: string | undefined,
  fallback: number,
  name: string,
) {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new BadRequestException(`${name} must be a positive integer`);
  }
  return parsed;
}
