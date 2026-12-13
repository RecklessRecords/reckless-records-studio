# Supabase security audit — Reckless Records Studio

## Audited deployment

- Project: `reckless-records-studio` (`ydlckcxfrvvbmaoqpnmn`)
- Region: `eu-west-1`; PostgreSQL 17
- Public application tables observed: 14; RLS enabled on all 14.
- Storage buckets: `rr-audio` and `studio-media`; both private.
- The deployed `profiles` table currently contains the role value `management`.

## Function review

The deployed definitions were read from `pg_proc`/ `pg_get_functiondef` and compared with `supabase/schema.sql`.

| Function | Purpose observed | Client execution |
|---|---|---|
| `current_user_role()` | Reads the signed-in user's profile role | Keep authenticated; deny anon/PUBLIC |
| `is_staff()` | RLS helper for staff roles | Keep authenticated; deny anon/PUBLIC |
| `is_admin()` | RLS helper for management/admin | Keep authenticated; deny anon/PUBLIC |
| `can_manage_content()` | RLS helper for content roles | Keep authenticated; deny anon/PUBLIC |
| `mark_team_message_read(uuid)` | Marks a message read only when caller is its recipient | Keep authenticated; deny anon/PUBLIC |
| `handle_new_user()` | Auth user insert trigger; creates viewer profile | Trigger only; deny direct client execution |
| `rls_auto_enable()` | DDL event trigger that enables RLS on public tables | Event trigger only; deny direct client execution |

All seven functions use SECURITY DEFINER. Their definitions use an explicitly set search_path; references to application objects are schema-qualified. The five request-facing functions need authenticated EXECUTE because existing RLS policies call them. Removing authenticated access would break policy evaluation. The trigger functions do not need client EXECUTE grants. A critical schema/function mismatch was also found: the live `profiles_role_check` allows `besucher` but the deployed `handle_new_user()` inserts `viewer`. New-user profile creation can therefore fail. The migration replaces the trigger function with the schema-consistent `besucher` default before tightening its grants.

## Proposed migration

`supabase/migrations/20261214000100_secure_function_execute_grants.sql` revokes PUBLIC/anon access from the five request-facing helpers, preserves authenticated/service_role access, and revokes direct client access from the two trigger functions. It is idempotent and includes a verification query.

**Not applied to the live database.** Review and apply it through the Supabase migration workflow, then verify the output. The repo's deployed database currently reports no migration-history rows, so establish and use one migration process before future schema changes; do not blindly replay the old initial schema against this existing database.

## Additional findings requiring product-owner review

1. **Password breach protection:** Supabase Auth leaked-password protection is disabled. Enable it in Auth password/security settings after reviewing the sign-up/password UX.
2. **Profile visibility:** the current `profiles read authenticated` policy allows every signed-in user to read every profile row, including email addresses. Confirm whether the team directory needs email visibility; consider a restricted profile view or narrower SELECT policy.
3. **Broad read policies:** `articles`, `media_assets`, `production_tasks`, `promotions`, `shows`, and `studio_settings` include authenticated-wide read policies. Validate each table's data classification and whether drafts/internal settings should be visible to every signed-in role.
4. **Overlapping SELECT policies:** several tables have both broad read and management policies. PostgreSQL combines permissive policies with OR, so the management policy does not narrow the broad read policy.
5. **Performance:** Advisor reported 13 unindexed foreign keys and several RLS init-plan warnings. Add indexes only after checking existing indexes and representative query plans.
6. **Finance role mismatch:** the deployed app allows `management/admin` to open Finance, but the live finance RLS policies check `owner/admin`; the allowed profile-role CHECK constraint does not include `owner`. The app's finance form also checked `owner/admin`, blocking the valid `management` role from creating or editing entries. The migration replaces those four finance policies with `management/admin`, and the app-side form guard is aligned.
7. **Storage:** both buckets are private. The observed object policies restrict reads to staff; uploads for `rr-audio` require a user-id first folder. Confirm the client upload path follows this layout.
8. **Migration history:** Supabase reported no migration records. Adopt a tracked migration workflow before adding cloud playout, queue, scheduling, or audio metadata tables.

## Safe deployment sequence

1. Take a database backup / confirm PITR availability.
2. Review the migration in this branch, especially the signup-trigger role correction.
3. Apply the migration during a controlled window.
4. Run its verification query and Supabase Security Advisor again.
5. Test a new signup/profile bootstrap, sign-in, role-gated navigation, music library read/upload, show editing, content management, finance read/create/update/delete as management and admin, and team-mail read receipts with at least one account per role.
6. Enable leaked-password protection and separately review profile/email and broad read access.
7. Keep cloud playout and schema expansion in separate migrations with integration tests; do not store laut.fm ingest credentials in the desktop renderer or public tables.
