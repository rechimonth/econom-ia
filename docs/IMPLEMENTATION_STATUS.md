# ECONOM-IA — Implementation Status

Last updated: 2026-12-13

## Work branch and release boundary

- Branch: `openhands/econom-ia-scale-foundation`
- Base: `main`
- Pull request: https://github.com/rechimonth/econom-ia/pull/1
- Changes remain in a draft PR. `main` is untouched.
- No production deployment, remote Supabase migration, Stripe Live operation or personal data import has been performed from the repository integration.

## Hito 1 — Authenticated financial data

### Implemented

- Additive migration `20261212000000_financial_profiles_transactions.sql`.
- Per-user `profiles` and `transactions` tables with owner-only RLS and authenticated-only grants.
- Profile creation for new Auth users and backfill for existing Auth users.
- Server-side validation for transaction type, positive amount, currency, description, household counts and transaction date.
- Authenticated profile and transaction access via Supabase.
- Transaction CRUD with loading, error and retry states.
- Authenticated app session gate, sign-out, and read-only Auth email in the profile modal.
- Explicit user-confirmed import of legacy browser profile and transactions. Original localStorage copies are retained.
- Legacy profile import refuses to overwrite a non-default cloud profile and uses an optimistic `updated_at` check so a concurrent edit in another tab/session wins.
- Per-user `legacy_id` uniqueness makes transaction import retryable and prevents duplicate records.

## Hito 2 — Persistent tickets, OCR, budgets and goals

### Tickets and OCR

- Additive migration `20261213000000_financial_planning_and_tickets.sql`.
- Per-user `tickets` and `ticket_items` tables with owner-only RLS, authenticated-only grants and a composite foreign key tying each item to the same owner as its parent ticket.
- Invoker-privilege PostgreSQL RPC `create_ticket_with_items` creates the ticket and all lines atomically while preserving caller RLS.
- Explicit legacy ticket preview and import; duplicates are skipped through per-user legacy IDs and local copies are never deleted.
- Replaced simulated ticket scans with an authenticated OCR draft and persistent history.
- OCR endpoint: `POST /api/tickets/ocr`, Supabase bearer-token authentication and per-user rate limit of five requests per ten minutes.
- Supported image types: JPG, PNG and WebP; maximum image payload: 4 MB.
- The user must explicitly consent before the image is sent to the configured AI provider.
- Uses OpenAI Responses API strict JSON Schema output with `store: false`. Configure `OPENAI_OCR_MODEL` with a vision-capable model; it falls back to `OPENAI_MODEL`.
- OCR output is a draft. The user must inspect and confirm the merchant, date, total and item lines before persistence.
- The app/database do **not** retain the uploaded image or raw OCR text. Only normalized fields and line items reviewed and confirmed by the user are saved. The OCR instructions also exclude card, bank, payment and loyalty identifiers.
- An unreadable date or amount must be corrected by the user. OCR confidence is an estimate, not a guarantee.
- Saving a ticket does not automatically create an expense transaction.

### Budgets and goals

- Per-user monthly category budgets with create/edit/delete and RLS.
- Spending progress uses persisted expense transactions in the calendar month, with case-insensitive exact category matching.
- Per-user financial goals with target amount, user-maintained accumulated amount, target date and progress.
- Deleting a budget or goal does not alter financial transaction history.
- Goal balances are user-entered; there is no bank feed, automatic transfer or contribution ledger yet.

## Data protection and limitations

- All migrations are additive; no existing user tables are dropped or truncated.
- No legacy import deletes the old localStorage records.
- Actual profile, transaction and ticket imports must be initiated in the user's browser session that holds the legacy localStorage data, while signed into the intended account. The repository integration cannot access a browser's localStorage, so no personal user records were imported during this work.
- The profile importer blocks overwrites of populated cloud profiles and detects concurrent updates. Legacy ownership markers live in the browser; do not clear site data until the imported cloud records are verified.
- Receipt images are sent to the selected OCR provider only after the user's consent. They are not stored by this application. Provider-side processing/retention is still subject to the provider's current policies and account settings.
- The OCR API key remains server-side. Do not expose the Supabase service-role key or OpenAI key in frontend environment variables.
- OCR has not been exercised against a live provider in CI; staging must verify credentials, a vision-capable model, API URL, CORS, consent flow, and representative receipts.
- Transactions, tickets, budgets and goals currently use ARS. Multi-currency conversion is not included.
- Ticket values do not become expenses unless the user explicitly creates a separate transaction.
- Some existing price, inflation and neighborhood benchmark views still contain demonstration data. They must be labeled or replaced with timestamped, licensed and reproducible sources before users rely on them for consequential decisions.
- Additional scale work remains: pagination/server aggregation, audit events, OCR duplicate detection and reconciliation, backups/restore drills, export/deletion workflows, observability, accessibility and independent security review.
- Branch CI retains patched dependencies: backend `body-parser` 2.4.0, `ip-address` 10.7.4, `qs` 6.16.1; frontend Vite 6.4.4 and `source-map-js` 1.2.2.
- GitHub Actions permissions are restricted to `contents: read`; the workflow no longer pushes lockfile changes.

## Verification

### Confirmed passing

On commit `96355a85b582cac6f0172e8bb67e19b66fc1d111`, GitHub Actions run [49056014501](https://github.com/rechimonth/econom-ia/actions/runs/49056014501) completed successfully:

- Frontend: `npm ci`, high-severity dependency audit and production build.
- Backend: `npm ci`, high-severity dependency audit and Node syntax checks.
- Database: isolated local Supabase startup, both additive migrations, then `supabase test db`.
- pgTAP: **57 tests, 0 failures — Result: PASS**.

The two-user test creates two Auth users and covers profiles, transactions, tickets, ticket items, budgets and goals. It verifies RLS enablement, owner-only visibility, cross-user isolation, forged owner-ID rejection, parent-child ownership and filtered update/delete attempts.

Commit `341eefb096c45865a21ad64358083d486aa5de0d` adds defensive validation for ticket quantities and budget category aggregation. Its CI run is the latest check for this exact PR head and must complete before it is considered green.

### Not performed

- The database migrations have run only in the ephemeral GitHub Actions Supabase stack. They have not been applied to staging or production.
- No deployment has been made.
- No live OpenAI OCR request or test with two real Supabase accounts has been performed.
- No personal browser-local data has been read, migrated or imported by the repository integration.
- Stripe Live and all real payment operations remain untouched.

## Next release gates

1. Complete CI for the latest PR head.
2. Back up a non-production Supabase project, apply the migrations in staging and validate restore before any production change.
3. Complete the profile/transaction/ticket import in the original browser and reconcile counts before clearing any local data.
4. Test RLS using two independent real Auth accounts in staging.
5. Exercise OCR with consented receipts across thermal paper, blur, low light and partial visibility; reconcile line totals against grand total and review low-confidence results.
6. Add pagination, aggregate queries, audit history, OCR duplicate detection and a goal contribution ledger.
7. Replace demo price/inflation/neighborhood values with timestamped, licensed, reproducible sources and show their provenance in the UI.
8. Finish privacy exports/deletion, accessibility, backup/restore, observability, incident response and independent security review.

## Ambition: build a Forbes-calibre company

Code changes alone cannot guarantee press coverage or commercial success. That requires a differentiated consumer problem, trustworthy financial insights, measurable household savings, retained adoption, credible distribution, sustainable unit economics and transparent operations. The current branch is an engineering milestone, not evidence of market traction or a Forbes outcome.
