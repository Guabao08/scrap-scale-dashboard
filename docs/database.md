# Weigh-in database

This dashboard uses its own Supabase project and schema. Do not apply these files to the original Thrift Tracker database. The Arduino sketch is unchanged: it posts completed stable weighing events directly to Supabase, not raw samples, heartbeats, or connection state. An event's arrival does not prove that a device is currently online.

## Fresh project setup

1. Create a separate Supabase project.
2. In its SQL Editor, run the complete contents of `supabase/migrations/202611110001_weigh_ins.sql` once. This migration creates the tables, grants, row-level security policies, insert trigger, void RPC, indexes, and an enabled `lara-scale-01` named **Lara Scale 01**. It is a fresh-schema migration, not a patch for an existing table of the same name. There is no automatic migration runner.
3. Disable public account sign-up in Supabase Auth. Create the approved staff email/password accounts in the Auth dashboard. Every authenticated account in this project can read all scales and weigh-ins and void a weigh-in; there is no separate application role or staff allowlist in this schema. Keep account provisioning restricted to trusted administrators.
4. Configure the dashboard and existing sketch with this project's URL and **publishable** key. A publishable key is intended to be public. Never put database passwords, secret keys, or service-role keys in firmware, browser configuration, source control, or public examples. The application does not require a service-role key or a separate API server.
5. Before receiving real traffic, run the SQL behavior tests against a fresh disposable Supabase database with the migration applied. Tests need the database-owner role and roll back their fixtures. For example, using an appropriately protected database connection environment variable:

   ```sh
   psql "$DATABASE_URL" --set ON_ERROR_STOP=1 --file supabase/tests/weigh_ins.sql
   ```

   Alternatively, execute that complete test file in the disposable project's SQL Editor. Do not run it against a live deployment. These tests exercise PostgreSQL roles, RLS, and column privileges; a mocked JavaScript client is not a substitute.

Staff sign in using Supabase email/password authentication. The dashboard's Supabase client sends the resulting user access token for reads and voids. Supplying only the publishable key does not grant staff access.

## Exact firmware REST contract

Send only these three fields:

```sh
curl --fail-with-body \
  --request POST 'https://YOUR_PROJECT.supabase.co/rest/v1/weigh_ins' \
  --header 'apikey: YOUR_PUBLISHABLE_KEY' \
  --header 'Content-Type: application/json' \
  --header 'Prefer: return=minimal' \
  --data '{"event_id":"0123456789abcdef0123456789abcdef","scale_id":"lara-scale-01","weight_lb":12.375}'
```

This anonymous insert uses the `apikey` header only; do not add a publishable key as an `Authorization: Bearer` token. Keep `Prefer: return=minimal`, because anonymous callers have no read permission and must not request inserted rows back.

- `event_id`: exactly 32 lowercase hexadecimal characters, generated once for the completed event. Retries reuse the same ID and payload.
- `scale_id`: an existing enabled scale ID, currently `lara-scale-01`.
- `weight_lb`: a JSON number greater than zero and no greater than 10,000. PostgreSQL also rejects numeric NaN and infinities. This is a transport/data-sanity cap, **not the scale's physical capacity, a calibrated measurement guarantee, or abuse prevention**.
- A successful minimal insert normally returns HTTP `201` without a representation.
- An existing event ID produces HTTP `409` with PostgreSQL code `23505`. No upsert occurs: neither an identical retry nor a conflicting payload replaces the original measurement. The existing sketch already treats that duplicate as saved.
- Unknown/disabled scales, malformed event IDs, invalid weights, or missing required payload values are rejected. Duplicate detection is not device authentication and does not establish that a previously stored value was genuine.
- Anonymous callers cannot insert any timestamp, date, status, or void-audit field, even with a plausible value. They also cannot read, update, delete, or invoke the void RPC.

### Security boundary

**Anonymous writes are not device-authenticated.** Anyone who obtains the public project URL and publishable key can impersonate a known enabled scale, invent event IDs, submit plausible weights, or deliberately occupy another event ID. A scale ID, its enabled flag, the 10,000 lb cap, and a random event ID do not authenticate hardware or prevent spam, forged totals, or denial of service. Disabling a scale blocks further inserts for that scale, including the real device; it is an administrative switch, not proof of device identity.

These limits are inherent in compatibility with the current direct-REST sketch. Authenticating individual devices would require a firmware/protocol change and a different trusted ingestion boundary. No such change is included here. Anonymous users cannot inspect measurements or use the publishable key to edit/delete existing events, but staff should review suspicious measurements and void them as appropriate.

## Stored data and permissions

### `public.scales`

| Column | Meaning |
| --- | --- |
| `scale_id` | Text primary key used by the firmware. |
| `name` | Nonblank, human-readable dashboard name. |
| `enabled` | Whether new weigh-ins are accepted. |

Authenticated users can read all scale rows, including disabled ones, so historical filters remain usable. Anonymous users cannot read scales. Only database administrators/trusted administrative tools manage them. For example, in the SQL Editor:

```sql
update public.scales
set enabled = false
where scale_id = 'lara-scale-01';
```

Re-enable using the same statement with `enabled = true`. Disabling does not remove history.

### `public.weigh_ins`

| Column | Meaning |
| --- | --- |
| `event_id` | Text primary key: 32 lowercase hex characters. |
| `scale_id` | Required foreign key to `scales`. |
| `weight_lb` | Required positive finite numeric value, at most 10,000. |
| `received_at` | Server statement timestamp at insertion, stored as `timestamptz`. |
| `business_date` | Date of `received_at` in `America/New_York`, including DST rules. |
| `status` | `recorded` initially, or `voided` after a staff void. |
| `voided_at` | Server time of the first successful void, otherwise null. |
| `voided_by` | UUID of the authenticated user who first voided it, otherwise null. |
| `void_reason` | Required, trimmed reason for the first void, otherwise null. |

The insert trigger always sets server metadata, even for privileged inserts that provide their own values. Its narrowly scoped `SECURITY DEFINER` execution checks enabled-scale membership without exposing `scales` to anonymous readers. Direct execution of that trigger function is revoked. All functions fix their `search_path` to `public` and explicitly qualify protected tables.

The business date is **receipt date in Eastern Time**, not the device's local date or an inferred time of the physical weighing. A delayed/retried first successful upload after ET midnight belongs to the later receipt date. At `2026-01-01T04:59:59Z` the ET date is `2025-12-31`; at `2026-01-01T05:00:00Z` it is `2026-01-01`. In summer the UTC midnight boundary shifts to `04:00:00Z`. Client/session timezones do not control the stored date.

Authenticated callers have SELECT only on both tables: no direct INSERT, UPDATE, or DELETE. Anonymous callers have INSERT privileges only on `event_id`, `scale_id`, and `weight_lb`, plus the matching insert RLS policy. There are no anonymous SELECT policies or table-wide INSERT grants. Staff voiding is the sole application mutation of existing events. Database owners and privileged administrative roles remain trusted and can change database contents outside the application; RLS is not an audit boundary against those administrators.

`voided_by` deliberately stores the actor UUID without an Auth foreign key: removing an Auth account must not erase or null the historical actor. Recorded rows require all audit fields to be null; voided rows require a timestamp, actor UUID, and nonblank reason.

## Staff void RPC

Call `public.void_weigh_in(p_event_id text, p_reason text)` using an authenticated staff Supabase client:

```ts
const { data, error } = await supabase.rpc('void_weigh_in', {
  p_event_id: '0123456789abcdef0123456789abcdef',
  p_reason: 'Duplicate physical weighing',
})
```

The RPC returns the full retained weigh-in row. It requires an authenticated JWT with a user UUID and a nonblank reason. A missing event produces PostgreSQL `P0002`; an empty reason produces `22023`. The row is locked during the operation. The first successful void sets the status and audit fields; repeated or concurrent voids return that first result without changing its reason, actor, timestamp, weight, or original receipt date. The row is never deleted. Only authenticated users receive EXECUTE permission on the RPC.

Normal KPI totals/counts must use `status = 'recorded'` and the stored `business_date`. Keep voided rows visible in history with their audit details, and preserve disabled scales in historical filters. A void is a correction to totals, not an extra weighing or a negative-weight event. There is no raw telemetry table and no reliable live/online state in this data model.

## SQL test coverage

`supabase/tests/weigh_ins.sql` checks payload-only anonymous insertion, table/column/function grants, denied anonymous reads and mutations, forbidden metadata columns, server metadata overriding privileged input, enabled/disabled/unknown scales, positive finite bounds, event-ID shape, duplicate `23505` without overwrite, staff read access to disabled-scale history, denied direct staff mutations, mandatory void reasons and authenticated actors, retained first-void audit, and winter/summer ET date boundaries. It uses real `anon`/`authenticated` role switches and rolls back all fixtures and helpers. Execution results must be reported by whoever runs the tests; the presence of this file does not itself establish that a database was verified.
