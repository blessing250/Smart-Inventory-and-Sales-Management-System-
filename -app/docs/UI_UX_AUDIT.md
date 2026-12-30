# BizFlow Jewelry UI/UX audit

## Scope and method

Reviewed all App Router pages and API entry points under `app/`, the shared layouts and components under `frontend/`, and the list/query patterns in the related API and database code. This is a source and interaction audit; live browser, device, and production database behavior still require hands-on acceptance.

## Findings by area

| Area | Current experience | Priority |
| --- | --- | --- |
| Workspace shell | The sidebar has useful groups and an active state, but several unrelated links share icons, returns and reconciliation tools are hard to discover, and the mobile drawer has no Escape handling or focus return. | High |
| Design system | Pages use repeated Tailwind strings with differing gray/stone/blue/green palettes, heading spacing, borders, input heights, and button states. Global CSS defines only a small set of color variables and uses Arial. | High |
| Dashboard | Metrics are useful and come from business data, but the page is a long set of cards and tables without trends or date context. Its API loads complete product, sale, purchase and finance collections before slicing small recent lists. Loading is not distinguished from an empty business. | High |
| Products and stock | Product search is client-side over a complete list. Photo, product details, cost correction and inventory controls compete in one long form. Stock uses a wide table and fetches complete movement history. | High |
| Sales and payments | Checkout and split payments are supported. Sales history uses the shared server-paged history component, while payment tracking fetches all payments and filters in the browser. | High |
| Purchases and shipments | Core receiving and partial shipment workflows are present. Purchase and shipment history loads complete collections; long receiving forms and nested event histories make the pages dense on mobile. | High |
| Contacts and online orders | Useful business actions exist, but directory/history lists are fetched in full and table layouts rely on horizontal overflow. | Medium |
| Finance and expenses | Expenses already use server pagination and filters. Account, transfer, exchange and settlement forms are dense; finance history uses server pagination. | Medium |
| Reconciliation | Workflow steps are explicit and guarded. Several wide tables need controlled mobile overflow and clearer grouping between statement lines, system activity, and adjustments. | Medium |
| Reports | Existing operational report pagination is requested by the UI. Aggregate reports and export behavior are data-backed; filtering and chart/table hierarchy can be made clearer. | Medium |
| History | Server-side pagination, search, status, date and account filters already exist. Controls show only previous/next and page count; total record count and page-size selection exist but active filters are not summarized. | Medium |
| Authentication and recovery | Dedicated login, forgot-password and reset-password screens exist. Keep their security messages and no-referrer behavior while aligning typography and focus treatment. | Medium |
| Loading, empty, error and success feedback | Coverage varies by page. Some requests can fail without a retry action, and several tables can appear empty before data arrives. | High |
| Accessibility and responsive behavior | Some pages have labels, live status and horizontal overflow; touch sizes, focus styles, icon labels, table semantics, and small-screen layouts vary. | High |
| Backend scaling | Several read endpoints return entire tables. Server-side pagination is already established for history, expenses and operational reports and should be extended without changing existing consumers unexpectedly. | High |

## Existing strengths to preserve

- Owner-only APIs and existing business rules remain the source of truth.
- Expense, history, and operational-report queries already support server pagination.
- Existing retry keys, reconciliation controls, audit events, and confirmation steps protect important transactions.
- Product photos use the existing PostgreSQL storage and authenticated image API.
- Tailwind, Lucide icons, Recharts, and current API clients are sufficient; no new UI dependency is needed.

## Implementation order

1. Establish shared page, panel, field, button, status, and pagination styles; improve responsive navigation and focus behavior.
2. Replace dashboard full-list reads with bounded recent-data queries and show loading/error/empty states. Add only charts supported by existing aggregate data.
3. Extend list APIs with optional paginated responses while retaining legacy array responses for existing consumers. Move products, payments, purchases, shipments, contacts, orders, and stock views to server pagination and search.
4. Apply shared page headers, responsive tables, form sections, inline validation, and success/error feedback across each module.
5. Review date filters, report presentation, authentication/recovery screens, and mobile interaction details.
6. Run lint, TypeScript/build, targeted tests, the PostgreSQL suite against a disposable schema, and manual desktop/mobile workflow checks.

## Acceptance limits

Source review cannot prove camera permission behavior, touch ergonomics, contrast in actual displays, or transaction flows in a browser. Those checks are recorded as outstanding until exercised with a signed-in test owner and isolated database.
