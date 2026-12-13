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
- Added `supabase/tests/financial_rls.test.sql` with pgTAP coverage for profile/transaction RLS isolation, forged owner IDs, and owner CRUD.
- Added explicit local transaction import from the browser into the signed-in account, with per-record idempotency keys and a browser ownership marker; local copies are retained.
- Patched the backend lockfile to body-parser 2.4.0, ip-address 10.7.4, and qs 6.16.1.
- Patched the frontend to Vite 6.4.4 and source-map-js 1.2.2.
- Hardened CI permissions to `contents: read`; removed the workflow's direct lockfile commit/push path and unnecessary lockfile reconciliation step.

### Important behavior and limitations

- Existing browser localStorage transactions are not deleted or automatically imported. The movements screen offers a user-confirmed import into the active account, checks duplicates, and blocks reassignment of the same browser dataset to another account. The original browser copy remains intact.
- Saved local profile fields from the older browser version are not automatically imported; the user can re-enter them in the profile editor. Ticket history is also not part of this transaction import.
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
- GitHub Actions run `49053415379` passed on commit `f0eb5dfb99b97c27438e643fed76a7dee53c4f2b`: frontend install, high-severity dependency audit, and Vite production build passed; backend install, high-severity dependency audit, and Node syntax checks passed.
- Dependency audit findings from the first PR run were remediated with patched lockfile versions.
- CI workflow now uses read-only repository permissions and no longer pushes lockfile changes directly to `main`.

### Not yet verified

- The latest CI run for the subsequently hardened workflow and the newly added pgTAP test file is pending.
- The pgTAP RLS integration test has been authored but has not yet been run against a local Supabase database.
- The current execution environment could not resolve `github.com` for a local clone, so no local build or Supabase stack could be run here.
- The migration has not been applied to Supabase local, staging, or production.
- RLS isolation must not be treated as verified until the pgTAP test and manual two-user checks pass.

### Required next verification

1. Confirm the latest GitHub Actions run passes.
2. Clone this branch in a network-enabled environment.
3. Start a local Supabase stack and apply the migration.
4. Run `supabase test db` and verify the RLS pgTAP test passes.
5. Test create, read, update, and delete for a transaction under two independent authenticated users.
6. Complete the user-confirmed import of pre-existing localStorage data before deleting or migrating any browser records.
7. Only after local verification, review the draft PR and plan a separately approved staging migration.

## Remaining work

- Import of legacy local profile fields from localStorage.
- Persistent tickets and ticket items.
- Automated two-user RLS tests in CI.
- Budgets and financial goals.
- Real OCR integration.
- Live-source economic data and removal/labeling of demo metrics.
- Economic Twin calculation review.
- AI context from persisted transactions and confirmed tickets.
- Stripe webhook concurrency/idempotency hardening.
- Production deployment verification and observability.
