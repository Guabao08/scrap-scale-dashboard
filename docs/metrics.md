# Dashboard metrics and research

Population: events in the selected Eastern business dates and scale scope, evaluated at their current status. Operational metrics exclude voided records; exports preserve status and original metadata. Firmware and schema are unchanged.

## Implemented measures

- Total pounds and load count; mean = pounds/count; median = middle sorted value or mean of middle pair. Empty means/medians are undefined, not zero.
- Comparison: immediately preceding equal-inclusive-calendar-day interval. Absolute difference and percentage against positive baseline. No percentage against zero. Current day is incomplete; equal days do not imply equal schedules.
- Daily, Monday-week and monthly series, clipped to the selected interval. Empty bins mean no recorded receipts, not known inactivity.
- Six equal-width weight histogram bins, selected from the sample maximum with a nice width. Final upper limit inclusive. No outlier deletion; adaptive bins are not directly comparable across selections.
- Scale pounds, count, median, percentage of selected pounds, observed recording dates and latest all-status receipt. No inferred uptime or staff productivity.
- Receipt weekday/hour counts in America/New_York, including both repeated DST hours. Offline uploads can distort timing; not capture time or donor arrival.
- Audit reconciliation: all-status pounds − currently voided pounds = reported pounds. Void rate = voided count/all-status count. This uses original event business dates, not void-action dates; it is not equipment error rate.
- Complete date/scale export and searchable status-filtered matching-results export retain event identifiers and audit fields.

## Research decisions

[NIST location measures](https://www.itl.nist.gov/div898/handbook/eda/section3/eda351.htm) supports using median alongside mean for skewed loads. [NIST histograms](https://www.itl.nist.gov/div898/handbook/eda/section3/histogra.htm) supports showing distribution rather than assuming normality. [NIST outlier guidance](https://www.itl.nist.gov/div898/handbook/eda/section3/eda35h.htm) supports investigation rather than silently removing unusual records.

[Government chart guidance](https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/) and [dashboard accessibility guidance](https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-testing-dashboards-for-design-and-accessibility/) informed separate weight/count units, chart data tables, labeled controls and a numeric heatmap rather than color-only information.

[Government Data Quality Framework](https://www.gov.uk/government/publications/the-government-data-quality-framework/the-government-data-quality-framework) informed the distinction between refresh time, latest receipt, completeness and accuracy, plus explicit audit exclusions.

[EPA WARM requirements](https://www.epa.gov/waste-reduction-model/frequent-questions-about-waste-reduction-model) require material and management scenarios not in this payload. No carbon estimates, verified reuse or diversion percentage are presented. These sources are methodological references, not certification or a reuse-store KPI benchmark.

## Model and limits

Thrift Tracker reference: Layout.tsx grouped amber sidebar/mobile navigation; Dashboard.tsx white cards, sky scope pills and chart conventions; MonthlyIntakeTrend.tsx comparisons, supporting tables and partial-period caveats. Only relevant conventions are adapted; no unrelated sales goals, Pods, weather, donors or donation counts are invented.

No raw readings, capture timestamps, heartbeats, schedules, material classes, donor IDs or destination weights are collected. Public-key ingestion is not authenticated device identity. Never interpret a quiet table as proof the platform is empty or the scale is offline.
