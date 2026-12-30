const categoryBySqlStateClass = new Map([
  ['08', 'connection_error'],
  ['22', 'data_error'],
  ['23', 'constraint_error'],
  ['28', 'authentication_error'],
  ['42', 'query_error'],
]);

/** Return only allowlisted PostgreSQL metadata. Never include server-provided text or detail fields. */
export function safePostgresErrorDetails(error) {
  if (!error || typeof error !== 'object') return { category: 'database_error' };

  const candidate = error;
  const code = typeof candidate.code === 'string' && /^[0-9A-Z]{5}$/.test(candidate.code)
    ? candidate.code
    : undefined;
  const position = typeof candidate.position === 'string' && /^\d{1,12}$/.test(candidate.position)
    ? candidate.position
    : undefined;
  const category = code
    ? categoryBySqlStateClass.get(code.slice(0, 2)) ?? 'postgres_error'
    : 'database_error';

  return { code, position, category };
}
