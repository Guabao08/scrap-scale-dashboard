# Scrap Exchange Scale

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Scrap Exchange staff using the scale records for daily operations, management reporting and audit review. The user confirmed a balanced emphasis across these tasks.

## Product Purpose

Turn independently uploaded completed weigh-ins into understandable weight metrics, trends and auditable history. This is a separate application and Supabase project, not a new page or data source inside Thrift Tracker.

## Operating Context

NodeMCU-32S and HX711 firmware identifies a stable load and posts `event_id`, `scale_id`, and `weight_lb` directly to Supabase. The database supplies receipt time, America/New_York business date and audit status. Staff sign in with accounts in this independent Supabase project.

## Capabilities and Constraints

- Pounds; no automatic fixed container tare or unit conversion.
- One recorded event means one scale load, not one donor or donation.
- Receipt timestamps are not capture timestamps; offline uploads can arrive later.
- No continuous readings, occupancy, device heartbeat, material categories, destination weights or collection schedule are available.
- Recorded and voided history remain exportable. Void actions require a reason and retain an audit trail.
- Publishable-key anonymous writes are compatible with the supplied sketch but do not authenticate hardware. No claim of tamper-proof measurements.
- Current schema and firmware contract must remain compatible. Do not change the original Thrift Tracker repository or the earlier scale-stream project.

## Brand Commitments

The user explicitly requested the Thrift Tracker repository as the model for this revamp. Use its organizational identity and operational dashboard/report conventions, not a new unrelated brand. Interface text and project communication are English.

## Evidence on Hand

Original Thrift Tracker source and `public/help/dashboard.png`; this app's schema, validated fetch/export helpers and audit behavior. Research uses current official and established guidance with no publication-date cutoff, as confirmed by the user. No representative production dataset, targets, donor metadata or verified environmental-impact factors have been supplied.

## Product Principles

- Derive every number from available fields and name its denominator.
- Never confuse no recorded data with a known closure, missed donation or device outage.
- Use comparisons to support interpretation without fabricating goals or causation.
- Preserve auditable records and explain data limitations where they affect decisions.
