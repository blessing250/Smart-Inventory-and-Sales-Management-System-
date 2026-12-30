# BizFlow Jewelry

Owner workspace for a Kigali jewelry import and retail business. PostgreSQL is the only supported application database.

## Code layout

- `frontend/` contains feature pages, components, styles and browser API clients.
- `backend/api/` contains API handlers. `backend/auth/` handles sign-in, sessions and recovery. `backend/database/` holds business transactions, queries and schema migrations. `backend/reports/` builds report data and PDFs. `backend/http/` validates request bodies and uploads.
- `shared/types/`, `shared/validation/` and `shared/finance/` hold the data contracts, input schemas and calculations used across the app.
- `app/` contains Next.js route entry points. `scripts/` contains PostgreSQL owner recovery commands. Use PostgreSQL tooling for database backups.

See [PostgreSQL and pgAdmin](docs/POSTGRESQL.md) for database configuration, migrations, backup and restore, and test setup.

## Run locally

Install Node.js 24 and pnpm. From this directory, run `pnpm install --frozen-lockfile` and use your private `.env` for local settings. If you’re setting up a new checkout, copy `.env.example` to `.env` and fill in the values below. Next.js gives `.env.local` precedence when it exists.

```dotenv
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=<generated random secret>
BIZFLOW_OWNER_EMAIL=<owner email>
BIZFLOW_OWNER_NAME=<owner name>
BIZFLOW_OWNER_PASSWORD=<initial password, at least 12 characters and at most 72 bytes>
DATABASE_URL=<private PostgreSQL connection string>
BIZFLOW_POSTGRES_SCHEMA=<BizFlow PostgreSQL schema>
```

Restore or provision a PostgreSQL schema at the release's required version before starting the application. Run `pnpm dev` and sign in with the configured owner credentials. The first successful sign-in creates the owner in the existing schema. Remove the initial password from the environment afterward and restart the application.

Use the [PostgreSQL backup and restore runbook](docs/BACKUP_AND_RESTORE.md) for protected backups, restores and schema upgrades. The application does not create or upgrade schemas automatically.

The login page includes **Forgot password?** for the registered owner. [Account recovery setup](docs/ACCOUNT_RECOVERY.md) covers verified email, SMTP, local testing, and recovery when the registered mailbox is unavailable.

Business records retain their UUIDs for internal links. The application also displays searchable Payment, Sale, Purchase, Shipment, Expense, Customer and Supplier numbers; provider transaction references remain separate. Release 28 requires the reviewed PostgreSQL migrations to be applied explicitly in order from the database current version, after a verified backup. Upgrade version 26 databases using `scripts/migrations/postgres/v26-to-v27-business-reference-numbers.sql` followed by `scripts/migrations/postgres/v27-to-v28-view-owner-permissions.sql`. Fresh installations using `scripts/migrations/postgres/baseline-v27-clean-install.sql` must also apply `scripts/migrations/postgres/v27-to-v28-view-owner-permissions.sql`. Application startup does not migrate the schema.

## Verify

```sh
pnpm lint
pnpm test
pnpm build
```

- [Requirements](docs/SRS.md)
- [Database design](docs/DATABASE_DESIGN.md)
- [Entity relationships](docs/ERD.md)
- [Phase status and open requirements](docs/IMPLEMENTATION_PLAN.md)
- [Deployment guide](docs/DEPLOYMENT_GUIDE.md)
- [Release gates](docs/PRODUCTION_READINESS.md)

## Business API

The routes below are available to a signed-in owner. Writes return a JSON result or a validation error. Amounts use whole RWF except the original purchase unit price, which uses the selected currency's minor units. Purchase exchange rates are RWF per foreign currency unit multiplied by 1,000,000.

| Route | Operations |
| --- | --- |
| `/api/products` and `/api/products/[id]` | Create and list products, read or edit details, and archive eligible products. |
| `/api/products/[id]/image` | Read or upload a photo. Upload uses multipart form data with an `image` field. |
| `/api/products/import` | Preview or confirm up to 200 validated product rows from the browser. Explicit stock opening requires a positive cost. |
| `/api/stock` | List stock and movement history. POST records an adjustment. PUT records a physical count and checks its expected quantity. |
| `/api/purchases`, `/api/purchases/receive` | Create and list purchase orders. Receive confirmed locally received quantities by purchase line. |
| `/api/shipments` | List shipments, create manifests, dispatch, or `record` distinct receiving events with usable, damaged and missing quantities. The first event takes actual charges and the allocation method. Legacy shipments keep their original `receive` operation. |
| `/api/shipments/reconciliation` | List damage and shortage cases, optionally by shipment. Submit and decide claims, apply credits, record verified compensation, restore or return damaged goods, approve losses and reverse eligible financial resolutions. |
| `/api/sales`, `/api/sales/returns`, `/api/sales/receipt?id=…` | Create and list sales, record and list returns, and download PDF receipts. Checkout accepts optional account-specific `payments` and requires a `request_key` when they are supplied. |
| `/api/orders` | List online orders and send create, confirm, cancel or delivery actions. |
| `/api/payments` | List or record completed customer payments against a sale. |
| `/api/finance` | List native balances and RWF reporting activity. POST creates or disables accounts and records openings, same-currency transfers, exchanges, expenses and settlements. PUT reverses eligible postings. Foreign `amount`, `received`, `fee`, and `payable_minor` use cents or fen. `rate` is RWF per major unit multiplied by 1,000,000. `settled_on` is an optional Kigali date. |
| `/api/finance/expenses` | Post an operating expense using a stable request key, or list filtered expense history, category totals, recent categories and account balances. |
| `/api/finance/reconciliation` | Owner-only account reconciliation. GET lists account history or a reconciliation by ID. POST starts a snapshot, adds statement lines, matches equal signed native amounts, marks missing system entries with an explanation, completes the reconciliation, or posts an explicitly approved and reasoned account-only adjustment. |
| `/api/history` | Owner-only page and count for products, stock, purchases, shipments, receipts, sales, contacts, orders, finance, and audit. Supports search, type, dates, sorting and account filters, with a page size capped at 100. |
| `/api/contacts`, `/api/settings` | Manage contact IDs and review unlinked transactions. Manage business, receipt and owner details, category and channel suggestions, payment labels and purchase-rate defaults. |
| `/api/dashboard`, `/api/reports`, `/api/reports/export` | Read the dashboard or a report. Operational reports accept `report`, `q`, and `sort`. Dated reports accept inclusive Kigali `start` and `end` dates in YYYY-MM-DD format. Export accepts `format=pdf` or `format=excel` and uses the same filters. |

## Phase 2 workflows

From Shipments, open **Review damage, shortages and claims** to resolve receiving discrepancies. Review the quantity held and recorded cost before choosing a settlement or loss. The claim workflow separates approval from posting. Cash compensation currently posts to RWF accounts.

In Finance, add an account with its native currency before recording an opening balance. Use **Exchange currencies** when the source and destination currencies differ. For supplier payments made in another currency, also enter the original purchase amount that the payment discharges. The cash conversion and payable reduction are recorded separately.

Use **Finance → Account reconciliation** to compare a cash count or provider statement with the system balance for a Kigali date range. Add statement transactions and match them to equal signed ledger transactions; every unmatched system transaction must be matched or explained as missing before completion. The saved variance does not change the account. After completion, an owner may separately post a reasoned correction using the approved native-currency amount and conversion rate. That adjustment changes the account ledger only; it is not sales income or an operating expense.

At checkout, choose an eligible receiving account. Use **Add payment** for a split collection. POS and customer refunds use RWF accounts. The dashboard's available RWF funds excludes foreign balances, which are displayed by currency in Finance and the native account report.

## Phase 3 workflows

Use **Finance → Expenses / Money Out** or **Record expense** on the dashboard. Choose the account, category and amount, and review the date. For a foreign account, also enter the actual exchange rate. Optional notes, payee and references are under **More details**. Use **Attach receipt** while posting or in the details of a saved expense. PDF, JPEG, PNG and WebP files up to 2 MiB are supported. Edit future category suggestions in Settings. The expense history PDF and Excel links include all rows and category totals for the active date, category, account and search filters. Reverse ordinary expenses from history. Exchange fees link back to their exchange in Finance.

Product imports accept the first sheet of an XLSX file or a CSV with `sku`, `name`, `category`, and `selling_price` headings. Every row must pass the server preview and confirmation checks. Opening stock defaults to zero. The optional opening-stock switch accepts `quantity` and `purchase_price` and writes a stock movement for a new SKU only.

Purchase drafts are saved and reopened in the current browser. They do not create a purchase, payable or stock movement. A foreign purchase requires explicit confirmation of its actual rate on posting. Shipment receiving accepts a generated retry reference when the manual reference is blank.
