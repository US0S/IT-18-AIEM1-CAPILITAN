type EnvironmentValues = Record<string, unknown>;

const RUNTIME_DATABASE_URL_KEYS = [
  'DATABASE_URL_POOLED',
  'PRISMA_DATABASE_URL',
  'DATABASE_URL',
  'POSTGRES_URL',
] as const;

const MIGRATION_DATABASE_URL_KEYS = ['POSTGRES_URL', 'DATABASE_URL'] as const;

function isPostgresUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.trim() === '') return false;
  try {
    const protocol = new URL(value).protocol;
    return protocol === 'postgres:' || protocol === 'postgresql:';
  } catch {
    return false;
  }
}

function selectDatabaseUrl(
  environment: EnvironmentValues,
  keys: readonly string[],
  purpose: 'runtime' | 'migration',
): string {
  for (const key of keys) {
    const value = environment[key];
    if (isPostgresUrl(value)) return value;
  }

  const configuredKeys = keys.filter((key) => {
    const value = environment[key];
    return typeof value === 'string' && value.trim() !== '';
  });
  if (configuredKeys.length > 0) {
    throw new Error(
      `${configuredKeys.join(', ')} must contain a PostgreSQL URL (postgres:// or postgresql://); PrismaPg does not accept Prisma Accelerate URLs.`,
    );
  }

  const expectedKeys =
    purpose === 'runtime'
      ? RUNTIME_DATABASE_URL_KEYS.join(', ')
      : MIGRATION_DATABASE_URL_KEYS.join(' or ');
  throw new Error(`Set ${expectedKeys} to a PostgreSQL connection URL.`);
}

export function getRuntimeDatabaseUrl(
  environment: EnvironmentValues = process.env,
): string {
  return selectDatabaseUrl(environment, RUNTIME_DATABASE_URL_KEYS, 'runtime');
}

export function getMigrationDatabaseUrl(
  environment: EnvironmentValues = process.env,
): string {
  return selectDatabaseUrl(
    environment,
    MIGRATION_DATABASE_URL_KEYS,
    'migration',
  );
}
