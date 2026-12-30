# PostgreSQL Migration Baseline Recovery

## Classification

**NOT READY for production migration or cutover.** A version-27 clean-install baseline can be derived from the available local staging schema-only export, but the original version 1–23 history and a canonical version-24 schema cannot be recovered from this repository. The new-install baseline and current-version behavior can be tested independently; the historical upgrade path cannot be fully rehearsed without inventing a version-24 database state.

## Repository evidence

- Git branches and tags were inspected (`new`, `main`, `blessing`, `new-idea`, and `migration/spring-postgres-foundation`; no tags). The current Next.js PostgreSQL migration directory first appears in the `new` branch history with three scripts: v24→v25, v25→v26, and v26→v27.
- Earlier Git history has a `backend/database/business-schema.ts` definition, but that is not a PostgreSQL version-23 DDL snapshot and does not document an ordered version 1–23 migration chain.
- The Spring branch has Flyway V1–V11. Its architecture migration plan says the current Next.js/SQLite business application remained authoritative and Spring migrations were part of a separate, incomplete architecture migration. These migrations do not establish the Next.js `bizflow_schema_version` sequence and are not safe substitutes for versions 1–23.
- Current runtime code requires exactly one `bizflow_schema_version` row at version 27. The three tracked SQL scripts enforce exact previous versions and update this single marker transactionally. There is no per-migration ledger, checksum, or adoption record.
- The available schema source is an 80,555-byte schema-only export of the local staging database at PostgreSQL 18.7, obtained during the prior Phase 2 work. It contains DDL but no business rows. This is evidence for a current version-27 baseline, not evidence of historical schemas or production state.

## Chosen strategy

Use strategy C for new installations: provision an empty database from `scripts/migrations/postgres/baseline-v27-clean-install.sql`, derived from the current staging schema, and leave the v24→v25→v26→v27 chain available only for databases whose version-24 starting state is independently verified. A baseline is a new-install path; it is never an instruction to run against an existing BizFlow schema.

Advantages: a new installation does not need fabricated historical transitions; the application can start at its required schema version; and existing reviewed forward scripts are preserved. Risks: the baseline is snapshot-derived and should be reviewed against a fresh release schema; role grants need security review; PostgreSQL 18 compatibility is assumed; and databases below version 24 still lack a supported upgrade route.

Compatibility rules:

- **New empty database:** baseline is eligible only when `bizflow_stage` does not exist and the required `bizflow_app` role has been provisioned. The script fails closed if the schema already exists.
- **Known version 24:** use only the reviewed v24→v25→v26→v27 scripts after backup, starting-schema inventory, and explicit approval. The v24 schema must be proven from authoritative deployment records or a verified backup; this repository cannot currently provide that proof.
- **Already version 27:** inspect the schema marker and structural inventory; do not rerun the baseline or any forward migration. The application’s version gate recognizes exactly one version-27 row.
- **Unknown, duplicate, absent, or inconsistent marker:** stop. Compare catalog structure and migration records against a verified backup, then prepare a separately reviewed repair/adoption plan. Never insert or change the marker just to make the application start.

## Procedures

### New installation

1. Create a new empty PostgreSQL 18 database. Keep the schema owner separate from the app login and provision the reviewed `bizflow_app` role first.
2. Verify the database name and endpoint are the intended new installation. Check that `bizflow_stage` does not exist.
3. Review the baseline SQL and apply it as the schema owner with `psql -X -v ON_ERROR_STOP=1`.
4. Verify exactly one marker row at 27, expected table/function/index/constraint/foreign-key inventory, and the app role’s grants. Run the release’s disposable database test suite against a separate disposable test database.
5. Configure `DATABASE_URL` and `BIZFLOW_POSTGRES_SCHEMA=bizflow_stage` only after the checks pass.

### Existing database

1. Do not run the clean-install baseline. Record a verified backup and restoration test first.
2. Read the configured database and schema name from the deployment inventory, then take a read-only inventory of the marker rows and PostgreSQL catalog objects. Record grants, extension/collation/function definitions, table/column types, constraints, indexes, and row counts; do not disclose credentials.
3. Match the inventory to authoritative migration records and a release-matched backup. If the database is exactly version 24, rehearse the three forward scripts on a restored disposable copy. If it is exactly version 27, verify its structure and leave it unchanged. Any other or uncertain state requires manual DBA review.
4. Require a second-person approval before applying an approved forward migration or any separately designed marker adoption. Afterward, verify version 27, schema objects, grants, application readiness, and business integrity totals against the pre-migration record.

The current scripts wrap each migration in a PostgreSQL transaction, validate the exact starting marker, and update it before commit. On an SQL error, PostgreSQL aborts the transaction; the client must stop on error and disconnect/rollback. Restore from the pre-migration backup if transactional recovery or integrity checks are uncertain. No down migration is provided.

## Validation and unresolved test cases

- Git history and migration sources were inspected; no canonical current-app version-1–23 chain or version-24 snapshot was found.
- The earlier 72/72 PostgreSQL test result is evidence for application behavior on a disposable version-27 test schema, not evidence that historical migrations reach the same schema.
- The product-image assertion change in `backend/database/data-store.test.ts` is correct: `postgres-worker.mjs` returns worker-thread structured-cloned row values, which represent PostgreSQL `bytea` buffers as `Uint8Array`. The assertion still checks the exact content bytes and media type before and after replacement. It does not skip behavior or loosen the expected value.
- **Clean install (Test A): passed** on a fresh disposable PostgreSQL 18 database. The baseline created one version-27 marker, 37 tables, 104 indexes, 524 constraints, and 3 functions. A `pg_dump --schema-only` comparison with the source export was identical after excluding pg_dump’s unique `\restrict` tokens. The database contained no business rows at initialization.
- **Existing migration path (Test B): blocked/not run.** There is no authoritative version-24 schema export or fixture. No historical state was synthesized from v27, and the v24→27 scripts were not run against a fabricated database.
- **Already-current database (Test C): passed for the version gate.** The disposable baseline database was recognized by the application test suite at version 27. Reapplying the clean-install baseline was refused; the marker and 37-table schema remained intact.
- **Failure handling (Test D): passed for baseline transaction behavior.** An injected SQL failure immediately before COMMIT on a separate disposable database rolled back the entire baseline, leaving no `bizflow_stage` schema. This does not replace a rehearsal of a real v24 forward migration.
- **Application regression (Test E): passed.** `pnpm test` passed 9 files / 72 tests against the disposable v27 baseline; `pnpm exec tsc --noEmit`, `pnpm lint`, and `pnpm build` passed. Vitest emitted a Vite config-loader future-compatibility warning, but the run completed successfully.
- The database fixture truncates tables between test cases. The suite used only the newly created `bizflow_test_<12 hex>` container database; no staging or production database was reset.
- No production database was contacted, no existing database was reset, and no migration was executed.

## Production blockers

1. Recover or independently attest the schema at version 24 for a real upgrade rehearsal; do not synthesize it from version 27. Until then, upgrades from a version-24 installation are not verified.
2. Review the schema-only export’s provenance and compare the baseline against the exact release schema and managed PostgreSQL provider version.
3. Review the complete application role grants and provider TLS/pooling requirements.
4. Establish per-migration tracking/checksums or a signed DBA migration record before any production adoption. The current single integer marker cannot prove which scripts ran.
5. Identify actual production schema state from an authorized, read-only inspection and verify backup restoration before proposing any action.

