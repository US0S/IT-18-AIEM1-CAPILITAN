import {
  getMigrationDatabaseUrl,
  getRuntimeDatabaseUrl,
} from './database-url';

describe('database URL selection', () => {
  it('prefers a pooled PostgreSQL URL for runtime connections', () => {
    expect(
      getRuntimeDatabaseUrl({
        DATABASE_URL_POOLED: 'postgresql://pooled.example/db',
        DATABASE_URL: 'postgresql://direct.example/db',
      }),
    ).toBe('postgresql://pooled.example/db');
  });

  it('skips Prisma Accelerate URLs when a PostgreSQL connection URL is available', () => {
    expect(
      getRuntimeDatabaseUrl({
        PRISMA_DATABASE_URL: 'prisma+postgres://accelerate.example/db',
        POSTGRES_URL: 'postgresql://pooled.example/db',
      }),
    ).toBe('postgresql://pooled.example/db');
  });

  it('uses the direct PostgreSQL URL for migrations', () => {
    expect(
      getMigrationDatabaseUrl({
        DATABASE_URL_POOLED: 'postgresql://pooled.example/db',
        POSTGRES_URL: 'postgresql://direct.example/db',
      }),
    ).toBe('postgresql://direct.example/db');
  });

  it('rejects Accelerate-only URLs with an actionable error', () => {
    expect(() =>
      getRuntimeDatabaseUrl({
        PRISMA_DATABASE_URL: 'prisma+postgres://accelerate.example/db',
      }),
    ).toThrow('PrismaPg does not accept Prisma Accelerate URLs');
  });
});
