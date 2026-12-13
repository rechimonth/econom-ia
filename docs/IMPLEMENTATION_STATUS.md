# ECONOM-IA — Implementation Status

Last updated: 2026-12-12

## Work branch

`openhands/econom-ia-scale-foundation`

Base branch: `main`

The work is isolated from production. No merge, deployment, remote migration, or Stripe Live operation has been performed.

## Hito 1 — Financial profile and transaction persistence

### Implemented in this branch

- Added additive migration `20261212000000_financial_profiles_transactions.sql`.
- Added per-user `profiles` and `transactions` tables.
- Enabled row-level security and owner-only select/insert/update/delete policies for transactions.
- Enabled owner-only select/insert/update policies for profiles.
- Added profile creation for new Auth users and backfill for existing Auth users.
- Added server-side database constraints for transaction type, amount, currency, description, household counts, and transaction date.
- Added updated-at triggers.
- Added `src/services/financial/financialData.js` for authenticated profile and transaction access.
- Replaced the transaction hook's localStorage CRUD with Supabase CRUD.
- Added loading, error, and retry states to the movements screen.
- Connected the profile modal to Supabase and made the Auth email read-only in that modal.
- Protected the `#app` route behind a valid Supabase session.
- Added sign-out from the application navigation.
- Removed the fake initial profile and demo ticket history from the authenticated App bootstrap.

### Important behavior and limitations

- Existing browser localStorage records are not deleted or automatically imported. They are currently left untouched to avoid silently assigning old browser data to the wrong account. A user-confirmed import workflow is still required.
- Ticket history is not yet backed by Supabase; it is held only in current application memory until the ticket-persistence milestone is implemented.
- Other product areas still contain demonstration datasets. They must not be interpreted as verified current market data.
- The profile schema stores the existing financial-profile extension fields in `profile_data` while keeping identity and location fields structured.
- Transactions currently use ARS, matching the existing interface. Multi-currency support is not part of this hito.

## Verification status

### Completed checks

- Confirmed repository identity and current branch target before writes.
- Created a dedicated branch from `main`.
- Reviewed the affected source files and their existing contracts before modification.
- Confirmed the migration, service, hook, session guard, profile form, and movement UI changes are present on the work branch.

### Not yet verified

The current execution environment could not resolve `github.com` for a local clone, so the frontend build and backend checks have not been run locally.

The migration has not been applied to Supabase local, staging, or production.

RLS isolation between two real test identities has not yet been executed. Do not treat the security objective as fully verified until those tests pass.

### Required next verification

1. Clone this branch in a network-enabled environment.
2. Run `npm ci` and `npm run build`.
3. Run `npm --prefix server ci` and backend syntax checks.
4. Start a local Supabase stack.
5. Apply the migration locally.
6. Test two separate Auth users and prove they cannot read, update, or delete each other's profiles or transactions.
7. Test create, read, update, and delete for a transaction under each user.
8. Only after local verification, review the draft PR and plan a separately approved staging migration.

## Remaining work

- User-confirmed import of legacy localStorage transactions.
- Persistent tickets and ticket items.
- Automated two-user RLS tests in CI.
- Budgets and financial goals.
- Real OCR integration.
- Live-source economic data and removal/labeling of demo metrics.
- Economic Twin calculation review.
- AI context from persisted transactions and confirmed tickets.
- Stripe webhook concurrency/idempotency hardening.
- Production deployment verification and observability.
