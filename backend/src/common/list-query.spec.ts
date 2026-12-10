import { BadRequestException } from '@nestjs/common';
import {
  hasListQuery,
  listPage,
  normalizeListQuery,
} from './list-query';

describe('list query helpers', () => {
  it('uses the standard 15-item page defaults for filtered queries', () => {
    expect(normalizeListQuery({ search: '  Ada  ' })).toEqual({
      page: 1,
      limit: 15,
      skip: 0,
      search: 'Ada',
    });
  });

  it('rejects invalid page numbers and excessive page sizes', () => {
    expect(() => normalizeListQuery({ page: '0' })).toThrow(
      BadRequestException,
    );
    expect(() => normalizeListQuery({ limit: '101' })).toThrow(
      BadRequestException,
    );
  });

  it('returns standard page metadata and treats empty query values as unfiltered', () => {
    expect(hasListQuery({ search: ' ', page: '' })).toBe(false);
    expect(listPage([{ id: 1 }], 16, 2, 15)).toEqual({
      items: [{ id: 1 }],
      total: 16,
      page: 2,
      limit: 15,
      totalPages: 2,
    });
  });
});
