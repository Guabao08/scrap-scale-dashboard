import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { metricChange } from "../lib/analytics";
import type { Analytics, GroupBy, Period } from "../lib/analyticsTypes";

interface AnalyticsPanelsProps {
  analysis: Analytics;
  previous: Analytics;
  period: Period;
  previousPeriod: Period;
  groupBy: GroupBy;
  onGroupBy: (groupBy: GroupBy) => void;
  view: "dashboard" | "reports";
  onHistory: () => void;
  onScale: (id: string) => void;
  includesToday: boolean;
}

const weightFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const countFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});
const percentFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 1,
});
const axisFormat = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const businessDateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});
const receiptFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  timeZoneName: "short",
});
const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const hours = Array.from({ length: 24 }, (_, hour) => hour);
const groups: { value: GroupBy; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];
const axisTick = { fill: "#6b7280", fontSize: 12 };

function dateLabel(value: string) {
  return businessDateFormat.format(new Date(`${value}T00:00:00Z`));
}

function dateRange(from: string, to: string) {
  return from === to
    ? dateLabel(from)
    : `${dateLabel(from)} – ${dateLabel(to)}`;
}

function weight(value: number | null) {
  return value === null ? "Not available" : `${weightFormat.format(value)} lb`;
}

function changeLabel(
  current: number | null,
  previous: number | null,
  isCount: boolean,
) {
  if (current === null || previous === null)
    return "Comparison unavailable: no recorded loads in one or both periods.";
  const { difference, percent } = metricChange(current, previous);
  const signed = `${difference > 0 ? "+" : difference < 0 ? "−" : ""}${(isCount ? countFormat : weightFormat).format(Math.abs(difference))}`;
  const absolute = `${signed} ${isCount ? "loads" : "lb"}`;
  return percent === null
    ? `${absolute}; % unavailable (previous zero)`
    : `${absolute} (${percent > 0 ? "+" : percent < 0 ? "−" : ""}${percentFormat.format(Math.abs(percent))}%)`;
}

function EmptyRecorded({ allCount }: { allCount: number }) {
  return (
    <div className="empty-state">
      <strong>
        {allCount > 0
          ? "No recorded loads in this selection"
          : "No events received in this selection"}
      </strong>
      <p>
        {allCount > 0
          ? "All selected events are voided. They remain in the audit reconciliation and History."
          : "Try another business-date range or scale. No records does not establish no activity or a device outage."}
      </p>
    </div>
  );
}

function MetricCards({
  analysis,
  previous,
}: Pick<AnalyticsPanelsProps, "analysis" | "previous">) {
  const cards = [
    {
      label: "Recorded weight",
      value: analysis.metrics.totalWeight,
      previous: previous.metrics.totalWeight,
      count: false,
      context: "Sum of recorded load weights",
    },
    {
      label: "Recorded loads",
      value: analysis.metrics.loadCount,
      previous: previous.metrics.loadCount,
      count: true,
      context: "One event is one load, not one donor",
    },
    {
      label: "Mean load weight",
      value: analysis.metrics.meanWeight,
      previous: previous.metrics.meanWeight,
      count: false,
      context: "Recorded weight divided by recorded loads",
    },
    {
      label: "Median load weight",
      value: analysis.metrics.medianWeight,
      previous: previous.metrics.medianWeight,
      count: false,
      context: "Middle load weight; less sensitive to extremes",
    },
  ];
  return (
    <div className="metric-grid">
      {cards.map((card) => (
        <article
          className="metric-card"
          key={card.label}
          aria-label={card.label}
        >
          <h2 className="metric-label">{card.label}</h2>
          <p className="metric-value">
            {card.value === null
              ? "Not available"
              : card.count
                ? countFormat.format(card.value)
                : weight(card.value)}
          </p>
          <p className="comparison">
            {changeLabel(card.value, card.previous, card.count)}
          </p>
          <p className="metric-context">{card.context}</p>
        </article>
      ))}
    </div>
  );
}

function VolumeTrend({
  analysis,
  period,
  groupBy,
  onGroupBy,
}: Pick<
  AnalyticsPanelsProps,
  "analysis" | "period" | "groupBy" | "onGroupBy"
>) {
  const [measure, setMeasure] = useState<"weight" | "count">("weight");
  const timeline = useMemo(
    () =>
      analysis.timeline.map((point) => ({
        ...point,
        rangeLabel: dateRange(point.start, point.end),
      })),
    [analysis.timeline],
  );
  const noRecordBuckets = timeline.filter((point) => point.count === 0).length;
  const unit = measure === "weight" ? "lb" : "loads";
  return (
    <section className="panel chart-wide" aria-label="Recorded volume trend">
      <div className="panel-header">
        <div>
          <h2>Recorded volume trend</h2>
          <p className="panel-subtitle">
            {dateRange(period.from, period.to)} · ET business dates · {unit}
          </p>
        </div>
        <div className="chart-controls">
          <div className="segmented" role="group" aria-label="Trend measure">
            <button
              type="button"
              aria-pressed={measure === "weight"}
              onClick={() => setMeasure("weight")}
            >
              Weight (lb)
            </button>
            <button
              type="button"
              aria-pressed={measure === "count"}
              onClick={() => setMeasure("count")}
            >
              Loads
            </button>
          </div>
          <div className="segmented" role="group" aria-label="Group trend by">
            {groups.map((group) => (
              <button
                key={group.value}
                type="button"
                aria-pressed={groupBy === group.value}
                onClick={() => onGroupBy(group.value)}
              >
                {group.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      {analysis.metrics.loadCount === 0 ? (
        <EmptyRecorded allCount={analysis.audit.allCount} />
      ) : (
        <>
          <div className="chart-frame" aria-hidden="true">
            <ResponsiveContainer width="100%" height={280} minWidth={0}>
              <LineChart
                data={timeline}
                margin={{ top: 12, right: 20, bottom: 16, left: 8 }}
                accessibilityLayer={false}
              >
                <CartesianGrid
                  stroke="#e5e7eb"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={axisTick}
                  tickLine={false}
                  axisLine={{ stroke: "#d1d5db" }}
                  minTickGap={28}
                />
                <YAxis
                  tick={axisTick}
                  tickLine={false}
                  axisLine={false}
                  domain={[0, "auto"]}
                  allowDecimals={measure === "weight"}
                  tickFormatter={(value) => axisFormat.format(Number(value))}
                  width={60}
                />
                <Tooltip
                  labelFormatter={(_, payload) =>
                    String(payload[0]?.payload.rangeLabel ?? "")
                  }
                  formatter={(value) => [
                    measure === "weight"
                      ? weight(Number(value))
                      : `${countFormat.format(Number(value))} loads`,
                    "Recorded",
                  ]}
                />
                <Line
                  type="linear"
                  dataKey={measure}
                  stroke="#16a34a"
                  strokeWidth={2}
                  dot={
                    timeline.length <= 31 ? { r: 3, fill: "#16a34a" } : false
                  }
                  activeDot={{ r: 4 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="subtle-note">
            Each point totals recorded loads in its selected date bucket. Zero
            means no recorded loads, not confirmed no activity.{" "}
            {countFormat.format(noRecordBuckets)} of{" "}
            {countFormat.format(timeline.length)} buckets have no records. Edge
            buckets include only selected dates.
          </p>
          <details>
            <summary>View volume trend data table</summary>
            <div className="table-scroll">
              <table className="report-table">
                <caption>
                  Recorded volume, {dateRange(period.from, period.to)}; ET
                  business dates
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Date bucket</th>
                    <th scope="col">Weight (lb)</th>
                    <th scope="col">Loads</th>
                    <th scope="col">Record context</th>
                  </tr>
                </thead>
                <tbody>
                  {timeline.map((point) => (
                    <tr key={point.key}>
                      <th scope="row">{point.rangeLabel}</th>
                      <td>{weightFormat.format(point.weight)}</td>
                      <td>{countFormat.format(point.count)}</td>
                      <td>
                        {point.count === 0
                          ? "No recorded loads"
                          : "Recorded loads present"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

function ScaleContributions({
  analysis,
  period,
  onScale,
}: Pick<AnalyticsPanelsProps, "analysis" | "period" | "onScale">) {
  return (
    <section className="panel" aria-label="Scale contribution">
      <div className="panel-header">
        <div>
          <h2>Scale contribution</h2>
          <p className="panel-subtitle">
            {dateRange(period.from, period.to)} · recorded loads only; weight
            share of this selection
          </p>
        </div>
      </div>
      {analysis.audit.allCount === 0 ? (
        <EmptyRecorded allCount={0} />
      ) : (
        <div className="table-scroll">
          <table className="report-table">
            <caption>
              Recorded totals by scale. Last receipt includes any status in the
              selected business-date range.
            </caption>
            <thead>
              <tr>
                <th scope="col">Scale</th>
                <th scope="col">Weight (lb)</th>
                <th scope="col">Loads</th>
                <th scope="col">Median (lb)</th>
                <th scope="col">Weight share</th>
                <th scope="col">Recorded days</th>
                <th scope="col">Last receipt (ET)</th>
              </tr>
            </thead>
            <tbody>
              {analysis.scales.map((scale) => (
                <tr key={scale.scale_id}>
                  <th scope="row">
                    <button
                      type="button"
                      className="button-link"
                      onClick={() => onScale(scale.scale_id)}
                      aria-label={`View ${scale.name} scale records`}
                    >
                      {scale.name}
                    </button>
                    {!scale.enabled && (
                      <span className="muted"> (disabled)</span>
                    )}
                  </th>
                  <td>{weightFormat.format(scale.totalWeight)}</td>
                  <td>{countFormat.format(scale.count)}</td>
                  <td>
                    {scale.median === null
                      ? "Not available"
                      : weightFormat.format(scale.median)}
                  </td>
                  <td>
                    {scale.share === null
                      ? "Not available"
                      : `${percentFormat.format(scale.share)}%`}
                  </td>
                  <td>
                    {countFormat.format(scale.recordedDays)} /{" "}
                    {countFormat.format(period.days)}
                  </td>
                  <td>
                    {scale.lastReceivedAt ? (
                      <time dateTime={scale.lastReceivedAt}>
                        {receiptFormat.format(new Date(scale.lastReceivedAt))}
                      </time>
                    ) : (
                      "No receipts"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="subtle-note">
        Recorded days are business dates with at least one recorded load, out of
        selected calendar days—not operating days. A last receipt is not an
        uptime or online indicator.
      </p>
    </section>
  );
}

function Distribution({
  analysis,
  period,
}: Pick<AnalyticsPanelsProps, "analysis" | "period">) {
  return (
    <section className="panel" aria-label="Load weight distribution">
      <div className="panel-header">
        <div>
          <h2>Load weight distribution</h2>
          <p className="panel-subtitle">
            {dateRange(period.from, period.to)} · recorded loads · equal-width
            weight bins
          </p>
        </div>
      </div>
      {analysis.metrics.loadCount === 0 ? (
        <EmptyRecorded allCount={analysis.audit.allCount} />
      ) : (
        <>
          <p className="inline-stats">
            Sample N = {countFormat.format(analysis.metrics.loadCount)} loads ·
            Median {weight(analysis.metrics.medianWeight)} · Mean{" "}
            {weight(analysis.metrics.meanWeight)}
          </p>
          <div className="chart-frame" aria-hidden="true">
            <ResponsiveContainer width="100%" height={280} minWidth={0}>
              <BarChart
                data={analysis.histogram}
                barCategoryGap={0}
                margin={{ top: 12, right: 20, bottom: 24, left: 8 }}
                accessibilityLayer={false}
              >
                <CartesianGrid
                  stroke="#e5e7eb"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={axisTick}
                  tickLine={false}
                  axisLine={{ stroke: "#d1d5db" }}
                  minTickGap={18}
                  label={{
                    value: "Load weight (lb)",
                    position: "insideBottom",
                    offset: -18,
                    ...axisTick,
                  }}
                />
                <YAxis
                  allowDecimals={false}
                  tick={axisTick}
                  tickLine={false}
                  axisLine={false}
                  width={44}
                  tickFormatter={(value) => countFormat.format(Number(value))}
                />
                <Tooltip
                  labelFormatter={(label) => String(label)}
                  formatter={(value) => [
                    `${countFormat.format(Number(value))} loads`,
                    "Recorded",
                  ]}
                />
                <Bar
                  dataKey="count"
                  fill="#16a34a"
                  stroke="#ffffff"
                  strokeWidth={1}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="subtle-note">
            Bar height is the number of recorded loads in each weight interval.
            The mean can be pulled toward large loads; the median describes the
            middle. Unusual weights are retained unless explicitly voided.
          </p>
          <details>
            <summary>View weight-bin counts</summary>
            <div className="table-scroll">
              <table className="report-table">
                <caption>
                  Load weight bins (lb), {dateRange(period.from, period.to)}.
                  Lower bounds are inclusive; upper bounds are exclusive except
                  for the final bin.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Weight interval (lb)</th>
                    <th scope="col">Recorded loads</th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.histogram.map((bin) => (
                    <tr key={bin.lower}>
                      <th scope="row">{bin.label}</th>
                      <td>{countFormat.format(bin.count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

function ReceiptActivity({
  analysis,
  period,
}: Pick<AnalyticsPanelsProps, "analysis" | "period">) {
  const { counts, maximum } = useMemo(() => {
    const counts = new Map<number, number>();
    let maximum = 0;
    for (const cell of analysis.receiptHours) {
      counts.set(cell.weekday * 24 + cell.hour, cell.count);
      maximum = Math.max(maximum, cell.count);
    }
    return { counts, maximum };
  }, [analysis.receiptHours]);
  return (
    <section
      className="panel"
      aria-label="Receipt activity by weekday and hour"
    >
      <div className="panel-header">
        <div>
          <h2>Receipt activity</h2>
          <p className="panel-subtitle">
            {dateRange(period.from, period.to)} · recorded loads by server
            receipt weekday and hour · Eastern Time (ET)
          </p>
        </div>
      </div>
      <p className="subtle-note">
        This shows when the server received events, not when loads were
        captured. Offline or batched uploads can shift activity into a later
        hour or day. Counts combine all occurrences of each weekday in the
        selection; they are not per-day averages.
      </p>
      {analysis.metrics.loadCount === 0 ? (
        <EmptyRecorded allCount={analysis.audit.allCount} />
      ) : (
        <>
          <div className="table-scroll">
            <table className="report-table receipt-heatmap">
              <caption>
                Recorded event counts. Columns are 24-hour ET receipt hours (00
                = midnight, 12 = noon). Darker green supplements the visible
                count; 0 means no recorded receipts.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Weekday / hour ET</th>
                  {hours.map((hour) => (
                    <th
                      key={hour}
                      scope="col"
                      aria-label={`${String(hour).padStart(2, "0")}:00–${String(hour).padStart(2, "0")}:59 ET`}
                    >
                      {String(hour).padStart(2, "0")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weekdays.map((day, weekday) => (
                  <tr key={day}>
                    <th scope="row">{day}</th>
                    {hours.map((hour) => {
                      const count = counts.get(weekday * 24 + hour) ?? 0;
                      return (
                        <td
                          key={hour}
                          className="heat-cell"
                          style={{
                            backgroundColor:
                              count === 0
                                ? "#f9fafb"
                                : `rgba(22, 163, 74, ${0.08 + (0.22 * count) / maximum})`,
                          }}
                        >
                          {countFormat.format(count)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="subtle-note">
            No recorded receipts does not prove no loads, a closure or an
            outage. ET follows America/New_York daylight-saving time; a repeated
            fall-back hour is combined.
          </p>
        </>
      )}
    </section>
  );
}

function AuditReconciliation({
  analysis,
  period,
  onHistory,
}: Pick<AnalyticsPanelsProps, "analysis" | "period" | "onHistory">) {
  const { audit, metrics } = analysis;
  return (
    <section className="panel" aria-label="Audit reconciliation">
      <div className="panel-header">
        <div>
          <h2>Audit reconciliation</h2>
          <p className="panel-subtitle">
            {dateRange(period.from, period.to)} · all statuses grouped by
            original business date, not void date
          </p>
        </div>
        <button type="button" className="button-secondary" onClick={onHistory}>
          Review event history
        </button>
      </div>
      {audit.allCount === 0 && (
        <p className="empty-state">
          No received events match this selection. There are no records to
          reconcile.
        </p>
      )}
      <div className="table-scroll">
        <table className="report-table">
          <caption>
            All received weight − voided weight = recorded weight. Voided events
            stay in History and are excluded from recorded metrics.
          </caption>
          <thead>
            <tr>
              <th scope="col">Reconciliation step</th>
              <th scope="col">Weight (lb)</th>
              <th scope="col">Events</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">All received events</th>
              <td>{weightFormat.format(audit.allWeight)}</td>
              <td>{countFormat.format(audit.allCount)}</td>
            </tr>
            <tr>
              <th scope="row">Subtract voided events</th>
              <td>−{weightFormat.format(audit.voidedWeight)}</td>
              <td>−{countFormat.format(audit.voidedCount)}</td>
            </tr>
            <tr>
              <th scope="row">Recorded events</th>
              <td>{weightFormat.format(audit.recordedWeight)}</td>
              <td>{countFormat.format(metrics.loadCount)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="quality-grid">
        <div>
          <h3>Void rate</h3>
          <p>
            {countFormat.format(audit.voidedCount)} /{" "}
            {countFormat.format(audit.allCount)} events ·{" "}
            {audit.voidRate === null
              ? "Not available"
              : `${percentFormat.format(audit.voidRate)}%`}
          </p>
          <p className="muted">
            Voided event count divided by all received event count; not a weight
            percentage or an error-rate estimate.
          </p>
        </div>
        <div>
          <h3>Largest recorded load</h3>
          <p>{weight(metrics.maxWeight)}</p>
          <p className="muted">
            Largest weight in {countFormat.format(metrics.loadCount)} recorded
            loads. Review unusual values in History; no automatic exclusions.
          </p>
        </div>
        <div>
          <h3>Recorded-day coverage</h3>
          <p>
            {countFormat.format(metrics.recordedDays)} /{" "}
            {countFormat.format(period.days)} calendar days
          </p>
          <p className="muted">
            Days with recorded loads, not verified operating days or data
            completeness. Weight per recorded day:{" "}
            {weight(metrics.lbPerRecordedDay)}.
          </p>
        </div>
      </div>
      <p className="subtle-note">
        Reconciliation describes the stored event cohort, not unreported
        activity or measurement accuracy. Voiding an event updates its original
        business-date totals.
      </p>
    </section>
  );
}

export default function AnalyticsPanels(props: AnalyticsPanelsProps) {
  const { analysis, previous, period, previousPeriod, view, includesToday } =
    props;
  return (
    <>
      <div className="section-heading">
        <p className="panel-subtitle">
          Selected ET business dates: {dateRange(period.from, period.to)} (
          {countFormat.format(period.days)} calendar{" "}
          {period.days === 1 ? "day" : "days"}). Metrics use recorded status;
          last-receipt timestamps and audit include all statuses.
        </p>
        {includesToday && (
          <p className="subtle-note">
            Today is partial in Eastern Time. The current selection may increase
            as new or delayed events arrive; its comparison is not adjusted for
            elapsed hours.
          </p>
        )}
      </div>
      {view === "dashboard" ? (
        <>
          <p className="panel-subtitle">
            Compared with {dateRange(previousPeriod.from, previousPeriod.to)} (
            {countFormat.format(previousPeriod.days)} calendar{" "}
            {previousPeriod.days === 1 ? "day" : "days"}), using the same scale
            filter. Changes are descriptive, not better/worse ratings.
          </p>
          <MetricCards analysis={analysis} previous={previous} />
          <VolumeTrend
            analysis={analysis}
            period={period}
            groupBy={props.groupBy}
            onGroupBy={props.onGroupBy}
          />
          <ScaleContributions
            analysis={analysis}
            period={period}
            onScale={props.onScale}
          />
        </>
      ) : (
        <>
          <Distribution analysis={analysis} period={period} />
          <ReceiptActivity analysis={analysis} period={period} />
          <AuditReconciliation
            analysis={analysis}
            period={period}
            onHistory={props.onHistory}
          />
        </>
      )}
    </>
  );
}
