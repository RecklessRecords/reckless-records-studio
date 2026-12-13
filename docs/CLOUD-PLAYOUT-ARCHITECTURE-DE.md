# Cloud playout schema foundation

This proposal is based on the live Supabase inventory inspected on 2026-12-14. Existing `music_tracks`, `play_events`, `shows`, `studio_settings`, and private `rr-audio` storage are retained.

## What this migration adds

- Music analysis fields on `music_tracks`: duration, BPM, musical key, energy, explicit flag, and fingerprint.
- `playout_nodes`: worker identity and heartbeat/status, with no secrets.
- `playout_queue`: durable scheduled/priority queue for tracks, jingles, ads, sweepers, and emergency items.
- `playout_schedule_slots`: recurring weekly slots in an IANA timezone, linked optionally to existing shows.
- `playout_events`: operational lifecycle telemetry.
- `playout_commands`: authenticated control requests consumed by a trusted server worker.

## Security model

- New tables all have RLS enabled.
- Authenticated staff can inspect operational state.
- Staff can manage queue entries; content managers can manage schedule slots and enqueue control commands.
- The worker writes node state, queue claims/status, telemetry, and command results using a server-side service_role credential.
- No laut.fm ingest password, API token, Supabase service key, or other secret belongs in these tables or in the Electron renderer.
- The Supabase service_role key bypasses RLS; it must exist only in the worker's secret store/environment.

## Deployment and implementation status

This is a proposal migration only. It has not been applied to the live database. No existing records or policies are changed by this migration.

Before applying:
1. Deploy and verify the function-permission/signup correction from PR #40 first.
2. Confirm the cloud worker will use server-side service_role credentials and implement safe queue claiming (transaction/locking) before enabling production playout.
3. Review queue access: the current staff policy allows staff to insert/update queue entries. If only management should enqueue commands, keep the separate command table restricted as written.
4. Apply this migration in staging or during a controlled maintenance window.
5. Verify RLS with a visitor, DJ, editor, technician, admin, and management account.
6. Implement worker heartbeats, reconnect/fallback behavior, queue idempotency, and event retention before any live broadcast cutover.

## Deliberate non-goals

This migration does not start audio playback, configure Liquidsoap, provision a VPS, configure laut.fm, or make the desktop app a remote controller. Those require a separate worker/service, secure API boundary, real ingest credentials, and end-to-end testing.
