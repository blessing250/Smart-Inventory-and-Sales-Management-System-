# Payment methods configuration

## Supported customer payment methods

New sales, split-payment lines, online-order confirmations, and customer payment records accept only `Cash` and `Mobile Money`. Mobile Money references are optional. Financial receiving accounts remain a separate concept: a bank account can still be created and used in Finance, but `Bank Transfer` is not a customer payment selector option or an accepted customer payment method. Partial payment and unpaid balances are represented by the amount collected and the remaining sale balance; `Credit` is no longer a new payment method or sale input.

Payment method names are fixed in the UI. The existing payment label preference can still exist in old settings data, but new screens use the standard names and settings saves write only the two standard labels. No historical payment rows are rewritten.

## Workflows and reporting

- POS supports Cash, Mobile Money, partial payment, and split payments between the two methods.
- Customer Payments supports Cash or Mobile Money with optional provider reference, receiving account, and outstanding sale association.
- Online order confirmation supports Cash or Mobile Money; entering zero received records an outstanding balance.
- Returns continue to use the selected financial refund account. Refund totals in the Payments summary are grouped by the refund account's kind; bank accounts remain valid financial accounts.
- Payment history keeps stored historical method names visible. A legacy method is labelled `Historical method: ...` rather than remapped.
- Cash and Mobile Money totals are calculated from paid payment rows excluding reversed transactions. Total received is calculated once from those payment rows, and outstanding balance is calculated from sale balances. Refund totals are shown separately and are not added to payments received.
- Payment history supports search and method filtering for Cash and Mobile Money; choosing All methods retains access to historical rows.

## Historical data inspection

A read-only transaction against the configured PostgreSQL database found 2 Cash payment rows and 3 Mobile Money payment rows. It found no Bank Transfer or Credit payment rows, and no recorded refunds. Sales also used only Cash and Mobile Money as their stored method marker. No data migration was run. Financial bank accounts were not changed.

If future installations contain unsupported historical payment rows, keep them unchanged and visible as historical methods. Do not relabel them as Cash or Mobile Money. A future migration should be separately reviewed, preserve original values and audit history, and only run after a verified backup and explicit mapping decision.

## Validation and tests

The shared API payment-method schema accepts Cash and Mobile Money and rejects Bank Transfer, Credit, card, PayPal, and cryptocurrency inputs. The sales, split-payment, online-order, and customer-payment routes all use this schema. Tests added for accepted/rejected methods. Existing split-checkout integration coverage now uses only Cash and Mobile Money and still retains a separate bank financial account assertion.

Ran 25 tests across 6 non-database test files, ESLint, and a production build. Database integration tests were not run because dedicated `BIZFLOW_TEST_POSTGRES_URL` and `BIZFLOW_TEST_POSTGRES_SCHEMA` settings are not configured. The historical database inspection above was read-only.
