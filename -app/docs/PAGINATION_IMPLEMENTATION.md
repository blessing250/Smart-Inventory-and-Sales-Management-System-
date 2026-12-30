# Pagination implementation plan

## Existing server pagination

- `GET /api/history` validates page and size and performs filtering, count, ordering, and SQL pagination in `DataStore.getHistory`.
- `GET /api/finance/expenses` filters and paginates expense rows in PostgreSQL.
- `GET /api/reports?report=...&page=...&size=...` returns a page and total for operational reports.

## Remaining collections

Product, payment, purchase, shipment, contact, online-order, and stock movement reads currently return arrays. Their UI consumers include selectors as well as tables, so migration must keep old array behavior when pagination parameters are absent and add explicit list/search parameters for table views. Dashboard snapshots should use bounded database queries instead of paginating a full collection in the browser.

## Shared response

Use `{ rows, total, page, size, pages }`, with a maximum page size of 100 and `pages` at least 1. Keep stable ordering by date and unique ID. Validate filters on the server, reset to page 1 when filters change, clamp invalid high pages to the final page, and preserve all filters while moving between pages. A shared control should show the record range, total, page size, previous/next, and a compact page window; hide irrelevant controls for a single page and remain usable at narrow widths.

## Regression requirements

- Existing no-parameter API consumers continue receiving the existing full data shape.
- Search and filters run before count and pagination.
- Report exports remain complete and ignore table pagination.
- Workflow selectors continue to load the records they need or use a bounded search endpoint.
- Tests use a disposable PostgreSQL database and verify stable pages, accurate totals, boundary controls, and combined filters.
