# Weigh-in dashboard design

Operational extension of the existing Scrap Exchange scale workspace. Preserve its green identity and English labels; this is not a rebrand.

- Text `#17251b`, page `#f4f7f3`, primary `#166534`, secondary text `#52634f`, border `#d5dfd4`.
- System sans-serif; tabular numerals for weights and receipt times.
- Content max-width 1200px with 28px desktop / 18px mobile gutters. Four desktop metrics become two columns on mobile.
- Follow the reporting task: explain event-only data, select business dates/scale, review metrics and daily weights, then inspect or export history.
- No live platform weight, occupancy or online indicators: the supplied firmware transmits only completed events.
- Daily weights use accessible tabular labels with proportional bars. History scrolls inside its own container on narrow screens and shows 50 events per page; CSV includes all selected events.
- Voiding is an inline reason form, not deletion. Keep historical event IDs and audit reasons visible.
- Keyboard focus, loading, empty data, invalid date ranges, stale snapshots after refresh failure and error recovery are explicit.
