import type { ScaleRow, WeighIn } from "./data";
import type {
  Analytics,
  GroupBy,
  HistogramBin,
  MetricChange,
  Period,
  Preset,
  TimelinePoint,
} from "./analyticsTypes";

const DAY_MS = 86_400_000;
const HISTOGRAM_BINS = 6;
const receiptFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "2-digit",
  hourCycle: "h23",
});
const weekdayIndexes: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

function utcDate(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

function dateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: string, days: number): string {
  return dateString(new Date(utcDate(date).getTime() + days * DAY_MS));
}

function period(from: string, to: string): Period {
  return {
    from,
    to,
    days:
      Math.round((utcDate(to).getTime() - utcDate(from).getTime()) / DAY_MS) +
      1,
  };
}

function weekStart(date: string): string {
  return addDays(date, -((utcDate(date).getUTCDay() + 6) % 7));
}

function nextMonth(date: string): string {
  const value = utcDate(`${date.slice(0, 7)}-01`);
  value.setUTCMonth(value.getUTCMonth() + 1);
  return dateString(value);
}

/** Presets use inclusive calendar dates; current calendar periods stop at today. */
export function periodFromPreset(preset: Preset, today: string): Period {
  switch (preset) {
    case "today":
      return period(today, today);
    case "yesterday": {
      const yesterday = addDays(today, -1);
      return period(yesterday, yesterday);
    }
    case "this-week":
      return period(weekStart(today), today);
    case "last-week": {
      const start = addDays(weekStart(today), -7);
      return period(start, addDays(start, 6));
    }
    case "this-month":
      return period(`${today.slice(0, 7)}-01`, today);
    case "last-month": {
      const end = addDays(`${today.slice(0, 7)}-01`, -1);
      return period(`${end.slice(0, 7)}-01`, end);
    }
    case "this-year":
      return period(`${today.slice(0, 4)}-01-01`, today);
    case "last-year": {
      const year = Number(today.slice(0, 4)) - 1;
      return period(`${year}-01-01`, `${year}-12-31`);
    }
  }
}

/** The comparison is the immediately preceding, equally long inclusive date range. */
export function previousPeriod(from: string, to: string): Period {
  const { days } = period(from, to);
  return period(addDays(from, -days), addDays(from, -1));
}

/** A nonpositive baseline cannot provide a meaningful percentage comparison. */
export function metricChange(current: number, previous: number): MetricChange {
  const difference = current - previous;
  return {
    difference,
    percent: previous > 0 ? (difference / previous) * 100 : null,
  };
}

function bucketStart(date: string, groupBy: GroupBy): string {
  if (groupBy === "week") return weekStart(date);
  if (groupBy === "month") return `${date.slice(0, 7)}-01`;
  return date;
}

function nextBucket(date: string, groupBy: GroupBy): string {
  return groupBy === "month"
    ? nextMonth(date)
    : addDays(date, groupBy === "week" ? 7 : 1);
}

function timelineFor(
  from: string,
  to: string,
  groupBy: GroupBy,
): Map<string, TimelinePoint> {
  const timeline = new Map<string, TimelinePoint>();
  for (
    let key = bucketStart(from, groupBy);
    key <= to;
    key = nextBucket(key, groupBy)
  ) {
    const start = key < from ? from : key;
    const bucketEnd = addDays(nextBucket(key, groupBy), -1);
    const end = bucketEnd > to ? to : bucketEnd;
    timeline.set(key, {
      key,
      label: start === end ? start : `${start} – ${end}`,
      start,
      end,
      weight: 0,
      count: 0,
      average: null,
    });
  }
  return timeline;
}

function median(weights: number[]): number | null {
  if (!weights.length) return null;
  // These arrays belong to the accumulator, never to the caller.
  weights.sort((a, b) => a - b);
  const middle = Math.floor(weights.length / 2);
  return weights.length % 2
    ? weights[middle]
    : (weights[middle - 1] + weights[middle]) / 2;
}

function histogram(
  weights: readonly number[],
  maximum: number,
): HistogramBin[] {
  const rawWidth = maximum > 0 ? maximum / HISTOGRAM_BINS : 1;
  const magnitude = 10 ** Math.floor(Math.log10(rawWidth));
  const normalized = rawWidth / magnitude;
  const niceStep =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  const width = niceStep * magnitude;
  const boundary = (index: number) => Number((index * width).toPrecision(12));
  const bins = Array.from({ length: HISTOGRAM_BINS }, (_, index) => {
    const lower = boundary(index);
    const upper = boundary(index + 1);
    return {
      lower,
      upper,
      label: `${lower}–${index === HISTOGRAM_BINS - 1 ? "" : "<"}${upper} lb`,
      count: 0,
    };
  });
  for (const weight of weights) {
    let index = 0;
    while (index < HISTOGRAM_BINS - 1 && weight >= bins[index].upper) index++;
    bins[index].count++;
  }
  return bins;
}

function latestReceipt(current: string | null, candidate: string): string {
  if (current === null) return candidate;
  const difference = Date.parse(candidate) - Date.parse(current);
  if (difference !== 0) return difference > 0 ? candidate : current;
  // Postgres timestamps may carry microseconds, beyond Date's millisecond resolution.
  const remainder = (value: string) =>
    (value.match(/\.(\d+)/)?.[1] ?? "").padEnd(6, "0").slice(3);
  return remainder(candidate) > remainder(current) ? candidate : current;
}

interface ScaleAccumulator {
  scale: ScaleRow;
  totalWeight: number;
  weights: number[];
  dates: Set<string>;
  lastReceivedAt: string | null;
  voidedCount: number;
  voidedWeight: number;
}

function scaleAccumulator(scale: ScaleRow): ScaleAccumulator {
  return {
    scale,
    totalWeight: 0,
    weights: [],
    dates: new Set(),
    lastReceivedAt: null,
    voidedCount: 0,
    voidedWeight: 0,
  };
}

/**
 * Operational metrics use recorded loads only. The audit uses every status in the
 * original business-date cohort; void timestamps never move a load to another day.
 * Receipt-hour counts describe observed submissions in ET, not device availability.
 */
export function analyzeWeighIns(
  rows: readonly WeighIn[],
  scales: readonly ScaleRow[],
  options: { from: string; to: string; groupBy: GroupBy },
): Analytics {
  const { from, to, groupBy } = options;
  const timeline = timelineFor(from, to, groupBy);
  const byScale = new Map<string, ScaleAccumulator>();
  for (const scale of scales)
    byScale.set(scale.scale_id, scaleAccumulator(scale));
  const receiptHours = Array.from({ length: 7 * 24 }, (_, index) => ({
    weekday: Math.floor(index / 24),
    hour: index % 24,
    count: 0,
  }));
  const weights: number[] = [];
  const recordedDates = new Set<string>();
  let totalWeight = 0;
  let allCount = 0;
  let voidedCount = 0;
  let voidedWeight = 0;
  let lastReceivedAt: string | null = null;
  let firstDate: string | null = null;
  let lastDate: string | null = null;

  for (const row of rows) {
    if (row.business_date < from || row.business_date > to) continue;
    allCount++;
    lastReceivedAt = latestReceipt(lastReceivedAt, row.received_at);
    if (firstDate === null || row.business_date < firstDate)
      firstDate = row.business_date;
    if (lastDate === null || row.business_date > lastDate)
      lastDate = row.business_date;
    let scale = byScale.get(row.scale_id);
    if (!scale) {
      scale = scaleAccumulator({
        scale_id: row.scale_id,
        name: `${row.scale_id} (unregistered)`,
        enabled: false,
      });
      byScale.set(row.scale_id, scale);
    }
    scale.lastReceivedAt = latestReceipt(scale.lastReceivedAt, row.received_at);
    if (row.status === "voided") {
      voidedCount++;
      voidedWeight += row.weight_lb;
      scale.voidedCount++;
      scale.voidedWeight += row.weight_lb;
      continue;
    }

    totalWeight += row.weight_lb;
    weights.push(row.weight_lb);
    recordedDates.add(row.business_date);
    scale.totalWeight += row.weight_lb;
    scale.weights.push(row.weight_lb);
    scale.dates.add(row.business_date);
    const point = timeline.get(bucketStart(row.business_date, groupBy))!;
    point.weight += row.weight_lb;
    point.count++;
    const parts = receiptFormatter.formatToParts(new Date(row.received_at));
    const weekday =
      weekdayIndexes[parts.find((part) => part.type === "weekday")!.value];
    const hour = Number(parts.find((part) => part.type === "hour")!.value);
    receiptHours[weekday * 24 + hour].count++;
  }

  const medianWeight = median(weights);
  const loadCount = weights.length;
  for (const point of timeline.values())
    point.average = point.count ? point.weight / point.count : null;
  return {
    metrics: {
      totalWeight,
      loadCount,
      meanWeight: loadCount ? totalWeight / loadCount : null,
      medianWeight,
      minWeight: loadCount ? weights[0] : null,
      maxWeight: loadCount ? weights[loadCount - 1] : null,
      recordedDays: recordedDates.size,
      lbPerRecordedDay: recordedDates.size
        ? totalWeight / recordedDates.size
        : null,
    },
    timeline: [...timeline.values()],
    histogram: histogram(weights, loadCount ? weights[loadCount - 1] : 0),
    scales: [...byScale.values()].map((scale) => ({
      ...scale.scale,
      totalWeight: scale.totalWeight,
      count: scale.weights.length,
      average: scale.weights.length
        ? scale.totalWeight / scale.weights.length
        : null,
      median: median(scale.weights),
      share: totalWeight > 0 ? (scale.totalWeight / totalWeight) * 100 : null,
      recordedDays: scale.dates.size,
      lastReceivedAt: scale.lastReceivedAt,
      voidedCount: scale.voidedCount,
      voidedWeight: scale.voidedWeight,
    })),
    receiptHours,
    audit: {
      allCount,
      voidedCount,
      voidRate: allCount ? (voidedCount / allCount) * 100 : null,
      allWeight: totalWeight + voidedWeight,
      voidedWeight,
      recordedWeight: totalWeight,
      lastReceivedAt,
      firstDate,
      lastDate,
    },
  };
}
