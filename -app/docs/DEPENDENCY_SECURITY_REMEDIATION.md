# Dependency Security Remediation

**Date:** 2026-12-24  
**Scope:** Package manifest and pnpm lockfile only. No deployment, database access, business logic changes, or secret handling.

## 1. Original audit

Package manager: pnpm 10.33.4. The project uses `pnpm-lock.yaml` lockfile v9. `pnpm audit` initially reported 36 advisories: 2 critical, 19 high, 14 moderate, and 1 low. `pnpm audit --prod` initially reported no known vulnerabilities; all 36 findings were in development/build/test dependency paths, not the production dependency closure.

The audit contained multiple advisories for some packages, so the 36 findings reduced to nine affected package names. `next`, `react`, `pg`, and other production dependencies did not appear in the initial vulnerability findings.

## 2. Original affected packages and plan

Installed versions and ranges below are from the pre-remediation lockfile and audit. “Patched” is the minimum range reported by the registry advisory; the final installed version is recorded in the changes table.

| Package | Original installed version | Severity and vulnerable range(s) | Patched version | Dependency/use and plan |
| --- | --- | --- | --- | --- |
| `cross-spawn` | 7.0.6 | Critical and high; `>=7.0.0 <7.1.1` (advisories also reported `<7.1.0`) | 7.1.1+ | Transitive under direct dev dependency ESLint. Update its compatible 7.x resolution; used by development tooling, not app runtime. |
| `vite` | 8.0.14 | Critical, high, moderate, low; advisories included `<8.1.7` | 8.1.7+ | Transitive/peer under direct dev dependency Vitest. Pin a patched 8.x release satisfying Vitest’s Vite 8 peer range; only test tooling uses it. |
| `brace-expansion` | 1.1.15 and 5.0.6 | High/moderate; 1.x `<1.1.21`; 5.x ranges below `5.0.12` | 1.1.21+ / 5.0.12+ | Transitive below ESLint/minimatch and ESLint config/TypeScript parser. Update through compatible parent releases. |
| `js-yaml` | 4.1.1 | High/moderate; advisories required 4.x `>=4.3.2` | 4.3.2+ | Transitive under ESLint’s `@eslint/eslintrc`; refresh the compatible ESLint toolchain. |
| `postcss` | 8.5.15 | High/moderate; `<=8.5.22` (another advisory fixed at 8.5.18) | 8.5.23+ | Transitive below Tailwind’s PostCSS plugin. Update the existing Tailwind 4.x tools and lockfile. |
| `nanoid` | 3.3.12 | High; `<3.3.18` (advisories also fixed at 3.3.16) | 3.3.18+ | Transitive under PostCSS/Tailwind. Update through the refreshed build-tool dependency graph. |
| `minimatch` | 3.1.5 and 10.2.5 | Moderate; advisories for the 10.x line required 11.0.1+ and 11.0.8+ | 11.0.8+ for affected 10.x path | Transitive in the ESLint/TypeScript ESLint graph. Refresh compatible ESLint configuration and parser dependencies. The separate 3.x path is checked with its `brace-expansion` dependency. |
| `vitest` | 4.1.7 | Moderate; `<4.1.11` | 4.1.11+ | Direct dev dependency. Update within major 4 to a release that also resolves the paired mocker and Vite peer. |
| `@vitest/mocker` | 4.1.7 | Moderate; `<4.1.12` | 4.1.12+ | Transitive under Vitest. Update together with Vitest 4.1.12. |

## 3. Changes made

Direct versions changed without major upgrades:

- `next` and `eslint-config-next`: 16.4.6 → 16.5.3, kept on the same major and aligned with each other.
- `eslint`: 9.39.4 → 9.39.5, kept on major 9.
- `vitest`: 4.1.7 → 4.1.12, kept on major 4.
- `@tailwindcss/postcss` and `tailwindcss`: 4.3.0 → 4.3.5, kept on major 4.
- Added a pnpm override for `vite` 8.4.5. Vitest 4.1.12 declares Vite `^8.0.0` compatibility, so this patched test-tool version satisfies its peer range.
- Regenerated `pnpm-lock.yaml` using pnpm; verified `pnpm install --frozen-lockfile` succeeds.

Resolved transitive versions include:

| Package | Final resolved version(s) |
| --- | --- |
| `vite` | 8.4.5 |
| `@vitest/mocker`, `vitest` | 4.1.12 |
| `cross-spawn` | 7.1.2 |
| `js-yaml` | 4.3.3 |
| `minimatch` | 3.1.5 and 11.0.22 |
| `brace-expansion` | 1.1.22 and 5.1.6 |
| `postcss` | 8.5.23 and 8.5.35 |
| `nanoid` | 3.3.20 |

These were resolved by updating the affected parent dependency ranges and using the Vite override where Vitest’s peer dependency otherwise retained the vulnerable Vite lock entry. No dependency was removed and no unsafe/forced update command was used.

## 4. Final audit and remaining vulnerabilities

- Final `pnpm audit`: **No known vulnerabilities found** (0 critical, high, moderate, or low).
- Final `pnpm audit --prod`: **No known vulnerabilities found**.
- No known dependency vulnerabilities remain in either the full or production dependency graph at audit time.

## 5. Compatibility risks and limitations

- Next.js and its ESLint config moved to 16.5.3 in the same major release line. Production build and TypeScript checks passed after this update.
- Vite 8.4.5 is an exact pnpm override for the test toolchain; it satisfies Vitest 4.1.12’s declared `^8.0.0` peer range. Unit tests passed with this resolution.
- pnpm reports ESLint 9.39.5 as deprecated. It was kept on major 9 to avoid an unrelated ESLint 10 migration; consider ESLint 10 with a dedicated config compatibility review.
- Existing peer warning remains: NextAuth 4.24.15 declares optional Nodemailer `^7.0.7`, while the project has Nodemailer 10.6.1. The application uses Credentials auth and its own Nodemailer recovery sender; this is not an audit vulnerability and was not changed here.
- Vitest emits a warning that the current `vitest.config.ts` ESM form is unsupported by Vite’s future native config loader. Tests currently pass; this does not appear in the vulnerability audit and was not changed in this dependency-only task.
- PostgreSQL integration fixtures require `BIZFLOW_TEST_POSTGRES_URL` naming an isolated disposable test database and `BIZFLOW_TEST_POSTGRES_SCHEMA=bizflow_stage`. Neither was configured. No production database was contacted.

## 6. Tests performed

| Check | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` | Passed. |
| `pnpm audit` | Passed; no known vulnerabilities. |
| `pnpm audit --prod` | Passed; no known vulnerabilities. |
| `pnpm exec tsc --noEmit` | Passed. |
| `pnpm lint` | Passed. |
| Non-database tests | Passed: 6 files, 25 tests (shared validation, owner-route, recovery email helpers, finance reconciliation route, product image route). |
| Full `pnpm test` | 25 tests passed; 47 database-backed test setups failed before execution because the isolated PostgreSQL test database variables were not configured. This includes data-store and password-recovery integration coverage. |
| `pnpm build` | Passed with Next.js 16.5.3; compilation, TypeScript, and route generation completed. |
| Browser workflows | Not tested in this remediation. Do not treat login, product, sales, inventory, payments, purchase, expense, report, upload, or password-reset browser journeys as verified by this task. |

## 7. Final assessment

The dependency security remediation gate is clear: both complete and production-only audits report zero known vulnerabilities, and build/lint/TypeScript plus the non-database test subset passed. The application can proceed to Phase 2 dependency/security review.

This is not a production deployment approval. Before production signoff, configure the isolated PostgreSQL test database and rerun the full database-backed suite, then complete the remaining deployment and browser workflow checks. No deployment was performed.
