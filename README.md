# Scrap Exchange Weigh-in Dashboard

A standalone React + TypeScript application for the supplied NodeMCU-32S / HX711 Arduino sketch. Independent repository, deployment and Supabase project; no dependency on Thrift Tracker's database. English UI, pounds, and America/New_York business dates follow the existing Scrap Exchange app conventions.

## What this version does

- Receives the sketch's direct Supabase REST inserts into `public.weigh_ins`.
- Staff email/password sign-in; no public read access.
- This/last day, week, month and year presets, custom dates and scale scope.
- Weight and load count, mean/median, equal-calendar-length comparisons, daily/weekly/monthly trends and accessible data tables.
- Load-size distribution, Eastern receipt-activity heatmap, scale contribution and receipt recency, and void-weight reconciliation.
- Two primary views: Dashboard for KPIs and graphs; Measurements for the complete selected-period ledger with search, status and weight filters, sorting by receipt time/weight/scale/status, pagination, and matching-results CSV exports.
- Auditable void with required reason; the record stays in history but leaves KPI totals.
- Checks Supabase every five seconds while signed in. Pagination avoids Supabase's default 1,000-row truncation.

This firmware detects stability itself. It uploads completed events only, not continuous readings. The app therefore cannot determine current platform occupancy, display live weight, or tell whether a device is online. The timestamp shown is **server receipt time**, not the actual capture time; queued offline events can arrive on a later business date. A weigh-in is a load, not necessarily a donation or donor.

The interface follows Thrift Tracker's amber sidebar, sky controls, white cards and green intake charts. Dashboard is the default; Measurements is the second destination on desktop and mobile. Date and scale filters apply to both. The data guide is available inline from either view. See [metric definitions and research](docs/metrics.md). The current and preceding intervals are fetched together; failed refreshes are explicitly marked rather than converted into zero values.

## Setup

Requires Node 22.12 or newer.

1. Create a **new Supabase project**. Do not apply this schema to Thrift Tracker or the earlier `scrap-scale` application's schema.
2. Apply `supabase/migrations/202611110001_weigh_ins.sql` manually in Supabase SQL Editor. See [database setup](docs/database.md). The seeded scale ID is `lara-scale-01`, matching the sketch. If you already have a `weigh_ins` table, compare its schema first; this migration is for a fresh database, not a destructive overwrite.
3. In Supabase Authentication, create staff accounts and disable public sign-up. All authenticated accounts in this dedicated project may view and void weigh-ins.
4. Install dependencies and create local configuration:

```sh
npm install
cp .env.example .env.local
# Fill in the new project's URL and publishable key.
npm run dev
```

5. In the Arduino sketch, set `SUPABASE_URL` to the same project's HTTPS URL, `SUPABASE_KEY` to its publishable key, and retain `SCALE_ID = "lara-scale-01"` (or provision your chosen ID first). Configure Wi-Fi and a valid trusted root CA certificate. Never use a service-role or secret server key in firmware or `VITE_*` variables.
6. Upload a known load, wait for Serial `SAVED`, then sign in to the dashboard and verify the same event ID and pounds.

### Exact payload contract

```http
POST https://YOUR_PROJECT_REF.supabase.co/rest/v1/weigh_ins
apikey: sb_publishable_YOUR_KEY
Content-Type: application/json
Prefer: return=minimal
```

```json
{"event_id":"0123456789abcdef0123456789abcdef","scale_id":"lara-scale-01","weight_lb":6.00}
```

Successful new inserts return 201 with no body. The 32-character lowercase hex event ID is unique. A retry of an existing event returns 409 with PostgreSQL code `23505`, as expected by the sketch. The app never rounds or subtracts a fixed container tare from stored weights.

## Deploy separately

Create a new GitHub repository and connect **this directory** as its own Vercel project (Vite preset). Build command `npm run build`; output `dist`. Set these build-time variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Use values from the independent scale project. Set Supabase Auth Site URL to the deployed app's HTTPS URL. No Vercel API functions or service-role environment variables are needed. SQL migrations remain manual. A local Git repository has been initialized; GitHub publishing requires working local GitHub authentication.

### Hosted project

- Live app: https://scrap-scale-dashboard.vercel.app

- Private source: https://github.com/Guabao08/scrap-scale-dashboard
- Vercel project: `guabao08s-projects/scrap-scale-dashboard`, connected to that repository.
- Production tracks `main`; `vercel.json` explicitly selects Vite, `npm ci`, `npm run build`, and `dist`.
- Production/preview use the same public Supabase client configuration as the local app. No service-role keys are deployed.
- Staff still sign in through Supabase. Provision accounts in the separate scale project; set its Auth Site URL to the production domain for auth emails/recovery.

## Security boundary

The publishable key is public configuration, **not device authentication**. Anonymous clients can append validated weights for enabled registered scale IDs. They cannot read events, modify weights, choose server metadata, void events or delete data. Staff sign-in permits read and audited void operations.

Anyone who obtains the project URL/key and a registered scale ID can spoof uploads or consume database capacity. Validation and scale registration do not solve abuse or prove the sender is your ESP32. For stronger security, change the sketch to authenticate a device or send through a protected ingestion endpoint. Disable a compromised scale in SQL until corrected. Do not use this direct-public-write configuration as a tamper-proof financial/audit source.

## Firmware limitations the app cannot repair

The supplied sketch is intentionally left unchanged; this repository contains the app and database only.

- It uses GPIO3 for HX711 SCK, which is UART RX on NodeMCU-32S. This conflicts with Serial input. Moving SCK to GPIO18 and updating the constant avoids the conflict.
- It automatically tares at startup: the platform must be empty. A loaded restart can erase the load's apparent weight.
- The pending queue exists only in RAM; power loss drops unsent events. At 32 pending events, additional captures are not saved. The code latches a captured load even when queueing failed.
- HTTPS blocks sampling and can miss changes while posting. Sensor errors reset stability evidence, but offline loads are only recoverable while still queued in RAM.
- One reading inside the ±0.25 lb empty band immediately re-arms detection; mechanical noise may create duplicate physical-load events with different IDs. Database uniqueness prevents retry duplication, not these distinct IDs.
- The sketch saves the final stable-window sample, not an average, with at least 1 lb presence and 0.5 lb spread across 2 seconds. These are firmware choices, not server validation of stability.
- The blank root certificate placeholder is not operational. Supply the endpoint's real trusted root and keep NTP/DNS/HTTPS available.

Validate actual behavior with a known 6 lb reference, holding the load in place, removing/replacing, Wi-Fi interruption and a power cycle before relying on production KPIs. Void calibration records explicitly.

## Checks

```sh
npm run build
npm test
```

Pure data tests cover KPI and CSV behavior. The real SQL behavior suite is under `supabase/tests/`; run it only against a disposable test database as documented there. Software checks do not replace actual ESP32 uploads and cloud RLS verification.
