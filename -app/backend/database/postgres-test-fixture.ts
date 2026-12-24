import { PostgresDatabase } from './postgres-db';

const testDatabasePattern = /^bizflow_test_[a-f0-9]{12}$/;
const testSchemaName = 'bizflow_stage';

export function createPostgresTestDatabase() {
  const connectionString = process.env.BIZFLOW_TEST_POSTGRES_URL;
  const schema = process.env.BIZFLOW_TEST_POSTGRES_SCHEMA;
  if (!connectionString || schema !== testSchemaName) {
    throw new Error('PostgreSQL tests require BIZFLOW_TEST_POSTGRES_URL and BIZFLOW_TEST_POSTGRES_SCHEMA=bizflow_stage.');
  }

  let databaseName: string;
  try {
    const connection = new URL(connectionString);
    databaseName = decodeURIComponent(connection.pathname.slice(1));
    if (!/^postgres(?:ql)?:$/.test(connection.protocol)) throw new Error();
  } catch {
    throw new Error('PostgreSQL tests require a valid PostgreSQL test connection URL.');
  }
  if (!testDatabasePattern.test(databaseName)) {
    throw new Error('Tests may only modify a disposable database named bizflow_test_ followed by 12 hexadecimal characters.');
  }

  return new PostgresDatabase(connectionString, schema);
}

export function resetPostgresTestDatabase(db: PostgresDatabase) {
  const tables = db.prepare(`SELECT tablename FROM pg_catalog.pg_tables
    WHERE schemaname = ? AND tablename <> 'bizflow_schema_version'`).all(testSchemaName)
    .map(row => String(row.tablename));
  if (!tables.includes('users') || !tables.includes('accounts') || !tables.includes('product_cost_corrections')) {
    throw new Error('The disposable PostgreSQL test database is missing required BizFlow tables.');
  }
  const identifier = (name: string) => '"' + name.replaceAll('"', '""') + '"';
  const qualified = tables.map(table => `${identifier(testSchemaName)}.${identifier(table)}`).join(',');
  db.exec(`TRUNCATE TABLE ${qualified} RESTART IDENTITY CASCADE`);
  db.exec(`INSERT INTO accounts (id,name,kind) VALUES
    ('Cash','Cash','Cash'), ('Mobile Money','Mobile Money','Mobile Money'), ('Bank Transfer','Bank','Bank Transfer');
    INSERT INTO business_settings (id,name,address,phone,receipt_footer) VALUES (1,'BizFlow Jewelry','','','')`);
}
