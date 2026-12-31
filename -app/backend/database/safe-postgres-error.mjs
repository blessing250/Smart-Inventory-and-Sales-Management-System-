const categoryBySqlStateClass = new Map([
  ['08', 'connection_error'],
  ['22', 'data_error'],
  ['23', 'constraint_error'],
  ['28', 'authentication_error'],
  ['42', 'query_error'],
]);
const allowedCategories = new Set([
  'connection_error', 'data_error', 'constraint_error', 'authentication_error',
  'query_error', 'postgres_error', 'database_error', 'schema_mismatch',
]);

/** Return only allowlisted PostgreSQL metadata. Never include server-provided text or detail fields. */
export function safePostgresErrorDetails(error) {
  if (!error || typeof error !== 'object') return { category: 'database_error' };

  const candidate = error;
  const code = typeof candidate.code === 'string' &&
    (/^[0-9A-Z]{5}$/.test(candidate.code) || candidate.code === 'BIZFLOW_SCHEMA')
    ? candidate.code : undefined;
  const position = typeof candidate.position === 'string' && /^\d{1,12}$/.test(candidate.position)
    ? candidate.position
    : undefined;
  const propagatedCategory = typeof candidate.diagnosticCategory === 'string' && allowedCategories.has(candidate.diagnosticCategory)
    ? candidate.diagnosticCategory
    : undefined;
  const category = code === 'BIZFLOW_SCHEMA'
    ? 'schema_mismatch'
    : code
      ? categoryBySqlStateClass.get(code.slice(0, 2)) ?? 'postgres_error'
      : propagatedCategory ?? 'database_error';

  return { code, position, category };
}
