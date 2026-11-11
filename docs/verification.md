# Verification performed

## Build and pure behavior

- `npm run build`: TypeScript and Vite production build passed.
- `npm test`: all seven KPI/CSV regression tests passed.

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

No real account credentials or physical hardware were provided. No cloud deployment, hardware flashing or actual device upload is claimed.
