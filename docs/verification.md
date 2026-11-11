# Verification performed

## Build and pure behavior

- `npm run build`: TypeScript and Vite production build passed.
- `npm test`: all 17 current analytics/CSV regression tests passed. Superseded summary code/tests were removed during the dashboard revamp.

## Actual SQL execution

Applied `supabase/migrations/202611110001_weigh_ins.sql` and executed `supabase/tests/weigh_ins.sql` in a fresh disposable PGlite PostgreSQL instance. Supabase's `anon`, `authenticated`, `service_role`, `auth.uid()` and `auth.role()` were represented with test-only roles/functions; no live cloud project was touched.

The real schema and role-switched assertions passed: three-field anonymous insertion, denied reads and metadata writes, duplicate unique violation `23505` without overwrite, positive finite weight bounds, registered/enabled scales, Eastern business dates, staff access and first-void audit retention.

This does not verify Supabase's hosted API gateway, project settings or a physical ESP32 connection. Apply the schema and perform the documented REST/device acceptance checks against the actual separate project.

## Browser integration with synthetic HTTP responses

Exercised the actual React app in Chromium using intercepted Supabase HTTP responses, not inserted application state:

- Signed in through the real form.
- Recorded 6 lb + 4 lb, voided 9 lb: total 10 lb, two recorded events, average 5 lb, largest 6 lb.
- Scale selection reduced metrics to the selected scale's 4 lb event.
- Entered a void reason through the inline form; metrics then became 4 lb / one event and retained the audit rows.
- Clicked Export CSV, downloaded and read the file: all three selected events and their audit fields were present.
- Supplied 1,002 synthetic one-pound events. The app made four history requests (three data pages plus the terminal empty page), displayed total 1,002 lb and count 1,002, and paginated visible history from 1–50 to 51–100.
- Inspected full-page desktop 1440px and mobile 390px captures. The mobile document had no horizontal overflow; history scrolls within its own container.
- UI mechanical detector returned no findings.

Those initial checks used no real staff credentials or hardware. The later online deployment check is recorded below.

## Thrift Tracker-model revamp

- Final production build passed; chart/report and history/guide components are lazy-loaded.
- Actual Chromium sign-in and reporting were exercised with isolated synthetic Supabase HTTP responses on port 5182, without reading local secrets or changing the real database.
- Fixture: 65 events, one void; displayed 669 lb, 64 recorded loads, mean 10.45 lb and median 10 lb. A zero previous baseline displayed no fabricated percentage.
- Reports rendered all 168 numbered Eastern receipt-hour cells and a weight-bin data table.
- History moved to page 2; searching the calibration reason reduced results to one record and reset pagination.
- Inspected full-page 1440px desktop and 390px mobile captures. Both documents had no horizontal overflow; wide tables remain internally scrollable.
- The user's existing local service at http://localhost:5180/ returned HTTP 200 after integration and remains running.
- No schema or firmware changes; no new physical-device or live-cloud verification is claimed for this revamp.

## Online deployment

- Private repository: https://github.com/Guabao08/scrap-scale-dashboard
- GitHub `main` triggered a separate Vercel production build; deployment `dpl_8jLgw7mvLXTWLF21wJnXESEMHYRb` reached Ready.
- Public alias https://scrap-scale-dashboard.vercel.app loaded the actual sign-in form in Chromium with no reported page errors.
- The 17 tests and production build passed immediately before publishing. The optional no-mistakes review could not run because the machine's Claude OAuth session had expired; no automated review pass is claimed.
- Only the Supabase URL and publishable client key were provisioned to Vercel; local .env files were not committed.
- Supabase Auth settings endpoint returned 200. An anonymous `weigh_ins` read returned 200 with zero rows, not the permission denial expected from the included migration's explicit grants. This does not demonstrate a data leak, but live table privileges/RLS remain unverified and must be checked before production data use.
- No real staff sign-in, live insertion, void action or physical device upload was performed against the hosted project.

Run this read-only check in the independent project's Supabase SQL Editor:

```sql
select c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       has_table_privilege('anon', c.oid, 'SELECT') as anon_select_granted
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('scales', 'weigh_ins');
```

The included migration expects `rls_enabled = true` and `anon_select_granted = false` for both tables. Inspect differences rather than blindly reapplying the fresh-database migration to an existing database.
