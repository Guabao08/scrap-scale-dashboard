import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeWeighIns,
  metricChange,
  periodFromPreset,
  previousPeriod,
} from "../src/lib/analytics.ts";
import type { Preset } from "../src/lib/analyticsTypes.ts";
import type { ScaleRow, WeighIn } from "../src/lib/data.ts";

const scales: ScaleRow[] = [
  { scale_id: "intake-a", name: "Intake A", enabled: true },
  { scale_id: "intake-b", name: "Intake B", enabled: false },
  { scale_id: "intake-c", name: "Intake C", enabled: true },
];
const november = {
  from: "2026-11-01",
  to: "2026-11-30",
  groupBy: "day" as const,
};

function weighIn(id: number, overrides: Partial<WeighIn> = {}): WeighIn {
  return {
    event_id: id.toString(16).padStart(32, "0"),
    scale_id: "intake-a",
    weight_lb: 10,
    received_at: "2026-11-11T17:30:00Z",
    business_date: "2026-11-11",
    status: "recorded",
    voided_at: null,
    voided_by: null,
    void_reason: null,
    ...overrides,
  };
}

function voided(id: number, overrides: Partial<WeighIn> = {}): WeighIn {
  return weighIn(id, {
    status: "voided",
    voided_at: "2026-12-10T20:00:00Z",
    voided_by: "7fdce919-6681-462c-91f1-efaf3b69b3ca",
    void_reason: "Duplicate entry",
    ...overrides,
  });
}

test("calendar presets stop current periods today and use Monday weeks", () => {
  const cases: [Preset, string, string, number][] = [
    ["today", "2024-03-01", "2024-03-01", 1],
    ["yesterday", "2024-02-29", "2024-02-29", 1],
    ["this-week", "2024-02-26", "2024-03-01", 5],
    ["last-week", "2024-02-19", "2024-02-25", 7],
    ["this-month", "2024-03-01", "2024-03-01", 1],
    ["last-month", "2024-02-01", "2024-02-29", 29],
    ["this-year", "2024-01-01", "2024-03-01", 61],
    ["last-year", "2023-01-01", "2023-12-31", 365],
  ];
  for (const [preset, from, to, days] of cases) {
    assert.deepEqual(
      periodFromPreset(preset, "2024-03-01"),
      { from, to, days },
      preset,
    );
  }
  assert.deepEqual(periodFromPreset("this-week", "2026-11-09"), {
    from: "2026-11-09",
    to: "2026-11-09",
    days: 1,
  });
  assert.deepEqual(periodFromPreset("this-week", "2026-11-08"), {
    from: "2026-11-02",
    to: "2026-11-08",
    days: 7,
  });
  assert.deepEqual(periodFromPreset("last-month", "2027-01-01"), {
    from: "2026-12-01",
    to: "2026-12-31",
    days: 31,
  });
  assert.deepEqual(periodFromPreset("last-year", "2025-01-01"), {
    from: "2024-01-01",
    to: "2024-12-31",
    days: 366,
  });
});

test("previous periods have the same inclusive calendar-day length across leap days and DST", () => {
  assert.deepEqual(previousPeriod("2024-03-01", "2024-03-03"), {
    from: "2024-02-27",
    to: "2024-02-29",
    days: 3,
  });
  assert.deepEqual(previousPeriod("2026-03-08", "2026-03-10"), {
    from: "2026-03-05",
    to: "2026-03-07",
    days: 3,
  });
  assert.deepEqual(previousPeriod("2026-11-01", "2026-11-02"), {
    from: "2026-10-30",
    to: "2026-10-31",
    days: 2,
  });
  assert.deepEqual(previousPeriod("2027-01-01", "2027-01-01"), {
    from: "2026-12-31",
    to: "2026-12-31",
    days: 1,
  });
  assert.deepEqual(previousPeriod("2026-03-01", "2026-03-31"), {
    from: "2026-01-29",
    to: "2026-02-28",
    days: 31,
  });
});

test("metric changes return signed differences and percentages only for positive baselines", () => {
  assert.deepEqual(metricChange(125, 100), { difference: 25, percent: 25 });
  assert.deepEqual(metricChange(75, 100), { difference: -25, percent: -25 });
  assert.deepEqual(metricChange(0, 100), { difference: -100, percent: -100 });
  assert.deepEqual(metricChange(0, 0), { difference: 0, percent: null });
  assert.deepEqual(metricChange(10, 0), { difference: 10, percent: null });
  assert.deepEqual(metricChange(10, -5), { difference: 15, percent: null });
  assert.deepEqual(metricChange(-10, -5), { difference: -5, percent: null });
});

test("recorded metrics use the selected business-date cohort without mutating inputs", () => {
  const rows = [
    weighIn(1, { weight_lb: 9, business_date: "2026-11-02" }),
    weighIn(2, { weight_lb: 1, business_date: "2026-11-02" }),
    weighIn(3, { weight_lb: 5, business_date: "2026-11-04" }),
    weighIn(4, { weight_lb: 3, business_date: "2026-11-04" }),
    voided(5, { weight_lb: 500, business_date: "2026-11-03" }),
    weighIn(6, { weight_lb: 1_000, business_date: "2026-10-31" }),
    weighIn(7, { weight_lb: 2_000, business_date: "2026-12-01" }),
  ];
  const snapshot = structuredClone({ rows, scales });
  const result = analyzeWeighIns(rows, scales, november);
  assert.deepEqual(result.metrics, {
    totalWeight: 18,
    loadCount: 4,
    meanWeight: 4.5,
    medianWeight: 4,
    minWeight: 1,
    maxWeight: 9,
    recordedDays: 2,
    lbPerRecordedDay: 9,
  });
  assert.equal(result.audit.allCount, 5);
  assert.equal(result.audit.voidedWeight, 500);
  assert.deepEqual({ rows, scales }, snapshot);
  const odd = analyzeWeighIns(rows.slice(0, 3), scales, november);
  assert.equal(odd.metrics.medianWeight, 5);
  const single = analyzeWeighIns(
    [weighIn(8, { weight_lb: 0.0625 })],
    scales,
    november,
  );
  assert.equal(single.metrics.medianWeight, 0.0625);
  assert.equal(single.metrics.meanWeight, 0.0625);
});

test("empty and void-only cohorts retain calendar buckets but invent no operational activity", () => {
  const emptyMetrics = {
    totalWeight: 0,
    loadCount: 0,
    meanWeight: null,
    medianWeight: null,
    minWeight: null,
    maxWeight: null,
    recordedDays: 0,
    lbPerRecordedDay: null,
  };
  const empty = analyzeWeighIns([], scales, november);
  assert.deepEqual(empty.metrics, emptyMetrics);
  assert.deepEqual(empty.audit, {
    allCount: 0,
    voidedCount: 0,
    voidRate: null,
    allWeight: 0,
    voidedWeight: 0,
    recordedWeight: 0,
    lastReceivedAt: null,
    firstDate: null,
    lastDate: null,
  });
  assert.equal(empty.timeline.length, 30);
  assert.ok(
    empty.timeline.every(
      (point) =>
        point.count === 0 && point.weight === 0 && point.average === null,
    ),
  );
  assert.equal(empty.histogram.length, 6);
  assert.ok(empty.histogram.every((bin) => bin.count === 0));
  assert.equal(empty.receiptHours.length, 168);
  assert.ok(empty.receiptHours.every((cell) => cell.count === 0));
  assert.ok(
    empty.scales.every(
      (scale) =>
        scale.share === null && scale.average === null && scale.median === null,
    ),
  );
  const onlyVoid = analyzeWeighIns([voided(1)], scales, november);
  assert.deepEqual(onlyVoid.metrics, emptyMetrics);
  assert.equal(onlyVoid.audit.voidRate, 100);
  assert.equal(onlyVoid.audit.allWeight, 10);
  assert.equal(onlyVoid.audit.lastReceivedAt, "2026-11-11T17:30:00Z");
  assert.equal(onlyVoid.scales[0].lastReceivedAt, "2026-11-11T17:30:00Z");
  assert.equal(onlyVoid.scales[0].voidedCount, 1);
  assert.ok(onlyVoid.receiptHours.every((cell) => cell.count === 0));
});

test("daily buckets zero-fill leap days and preserve exact recorded averages", () => {
  const result = analyzeWeighIns(
    [
      weighIn(1, { business_date: "2024-02-28", weight_lb: 0.25 }),
      weighIn(2, { business_date: "2024-02-28", weight_lb: 0.75 }),
      voided(3, { business_date: "2024-02-29", weight_lb: 100 }),
      weighIn(4, { business_date: "2024-03-01", weight_lb: 2 }),
    ],
    [],
    { from: "2024-02-28", to: "2024-03-01", groupBy: "day" },
  );
  assert.deepEqual(result.timeline, [
    {
      key: "2024-02-28",
      label: "2024-02-28",
      start: "2024-02-28",
      end: "2024-02-28",
      weight: 1,
      count: 2,
      average: 0.5,
    },
    {
      key: "2024-02-29",
      label: "2024-02-29",
      start: "2024-02-29",
      end: "2024-02-29",
      weight: 0,
      count: 0,
      average: null,
    },
    {
      key: "2024-03-01",
      label: "2024-03-01",
      start: "2024-03-01",
      end: "2024-03-01",
      weight: 2,
      count: 1,
      average: 2,
    },
  ]);
});

test("weekly buckets start Monday and clip both partial weeks across a year boundary", () => {
  const result = analyzeWeighIns(
    [
      weighIn(1, { business_date: "2026-12-31", weight_lb: 2 }),
      weighIn(2, { business_date: "2027-01-03", weight_lb: 3 }),
      weighIn(3, { business_date: "2027-01-04", weight_lb: 7 }),
    ],
    [],
    { from: "2026-12-31", to: "2027-01-06", groupBy: "week" },
  );
  assert.deepEqual(result.timeline, [
    {
      key: "2026-12-28",
      label: "2026-12-31 – 2027-01-03",
      start: "2026-12-31",
      end: "2027-01-03",
      weight: 5,
      count: 2,
      average: 2.5,
    },
    {
      key: "2027-01-04",
      label: "2027-01-04 – 2027-01-06",
      start: "2027-01-04",
      end: "2027-01-06",
      weight: 7,
      count: 1,
      average: 7,
    },
  ]);
});

test("monthly buckets include empty months and exact clipped dates rather than full-month claims", () => {
  const result = analyzeWeighIns(
    [
      weighIn(1, { business_date: "2024-01-30", weight_lb: 2 }),
      weighIn(2, { business_date: "2024-03-02", weight_lb: 3 }),
    ],
    [],
    { from: "2024-01-30", to: "2024-03-02", groupBy: "month" },
  );
  assert.deepEqual(
    result.timeline.map(({ start, end, label, count }) => ({
      start,
      end,
      label,
      count,
    })),
    [
      {
        start: "2024-01-30",
        end: "2024-01-31",
        label: "2024-01-30 – 2024-01-31",
        count: 1,
      },
      {
        start: "2024-02-01",
        end: "2024-02-29",
        label: "2024-02-01 – 2024-02-29",
        count: 0,
      },
      {
        start: "2024-03-01",
        end: "2024-03-02",
        label: "2024-03-01 – 2024-03-02",
        count: 1,
      },
    ],
  );
  assert.equal(
    result.timeline.reduce((sum, point) => sum + point.weight, 0),
    result.metrics.totalWeight,
  );
  assert.equal(
    result.timeline.reduce((sum, point) => sum + point.count, 0),
    result.metrics.loadCount,
  );
});

test("six histogram bins are equal-width, left-inclusive, last-right-inclusive and conserve all loads", () => {
  const weights = [1, 9.999, 10, 20, 30, 40, 50, 60];
  const result = analyzeWeighIns(
    [
      ...weights.map((weight_lb, index) => weighIn(index + 1, { weight_lb })),
      voided(9, { weight_lb: 10_000 }),
      weighIn(10, { business_date: "2026-10-31", weight_lb: 10_000 }),
    ],
    scales,
    november,
  );
  assert.deepEqual(
    result.histogram.map(({ lower, upper, count }) => ({
      lower,
      upper,
      count,
    })),
    [
      { lower: 0, upper: 10, count: 2 },
      { lower: 10, upper: 20, count: 1 },
      { lower: 20, upper: 30, count: 1 },
      { lower: 30, upper: 40, count: 1 },
      { lower: 40, upper: 50, count: 1 },
      { lower: 50, upper: 60, count: 2 },
    ],
  );
  assert.equal(
    result.histogram.reduce((sum, bin) => sum + bin.count, 0),
    weights.length,
  );
  const unusual = analyzeWeighIns(
    [weighIn(1), weighIn(2, { weight_lb: 10_000 })],
    [],
    november,
  );
  assert.equal(unusual.metrics.totalWeight, 10_010);
  assert.equal(unusual.metrics.maxWeight, 10_000);
  assert.equal(unusual.histogram[0].upper, 2_000);
  assert.equal(
    unusual.histogram.reduce((sum, bin) => sum + bin.count, 0),
    2,
  );
});

test("fractional histogram boundaries classify exact boundary values without dropping the maximum", () => {
  const result = analyzeWeighIns(
    [0.01, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6].map((weight_lb, index) =>
      weighIn(index + 1, { weight_lb }),
    ),
    [],
    november,
  );
  assert.deepEqual(
    result.histogram.map((bin) => bin.count),
    [1, 1, 1, 1, 1, 2],
  );
  assert.equal(result.histogram[5].upper, 0.6);
  for (const bin of result.histogram)
    assert.ok(Math.abs(bin.upper - bin.lower - 0.1) < 1e-12);
});

test("scale summaries include disabled and unused scales, unknown IDs and all-status last receipts", () => {
  const result = analyzeWeighIns(
    [
      weighIn(1, { weight_lb: 10 }),
      weighIn(2, {
        scale_id: "intake-b",
        weight_lb: 30,
        business_date: "2026-11-12",
      }),
      weighIn(3, { scale_id: "unknown-device", weight_lb: 10 }),
      voided(4, {
        scale_id: "intake-a",
        weight_lb: 100,
        received_at: "2026-11-13T20:00:00Z",
      }),
    ],
    scales,
    november,
  );
  assert.deepEqual(
    result.scales.map((scale) => [
      scale.scale_id,
      scale.count,
      scale.totalWeight,
      scale.share,
    ]),
    [
      ["intake-a", 1, 10, 20],
      ["intake-b", 1, 30, 60],
      ["intake-c", 0, 0, 0],
      ["unknown-device", 1, 10, 20],
    ],
  );
  assert.equal(result.scales[1].enabled, false);
  assert.equal(result.scales[2].lastReceivedAt, null);
  assert.equal(result.scales[2].median, null);
  assert.equal(result.scales[0].lastReceivedAt, "2026-11-13T20:00:00Z");
  assert.equal(result.scales[0].voidedWeight, 100);
  assert.equal(result.scales[0].recordedDays, 1);
  assert.equal(result.scales[3].name, "unknown-device (unregistered)");
  assert.equal(
    result.scales.reduce((sum, scale) => sum + scale.totalWeight, 0),
    result.metrics.totalWeight,
  );
  assert.equal(
    result.scales.reduce((sum, scale) => sum + (scale.share ?? 0), 0),
    100,
  );
});

test("receipt heatmap is 168 Monday-first Eastern cells and counts both DST fallback receipts", () => {
  const result = analyzeWeighIns(
    [
      weighIn(1, {
        business_date: "2026-11-01",
        received_at: "2026-11-01T05:30:00Z",
      }),
      weighIn(2, {
        business_date: "2026-11-01",
        received_at: "2026-11-01T06:30:00Z",
      }),
      weighIn(3, {
        business_date: "2026-11-02",
        received_at: "2026-11-03T04:59:59Z",
      }),
      weighIn(4, {
        business_date: "2026-11-03",
        received_at: "2026-11-03T05:00:00Z",
      }),
      voided(5, {
        business_date: "2026-11-01",
        received_at: "2026-11-01T06:45:00Z",
      }),
    ],
    [],
    november,
  );
  assert.equal(result.receiptHours.length, 168);
  assert.deepEqual(
    result.receiptHours.filter((cell) => cell.count > 0),
    [
      { weekday: 0, hour: 23, count: 1 },
      { weekday: 1, hour: 0, count: 1 },
      { weekday: 6, hour: 1, count: 2 },
    ],
  );
  assert.equal(
    new Set(result.receiptHours.map((cell) => `${cell.weekday}:${cell.hour}`))
      .size,
    168,
  );
  assert.equal(
    result.receiptHours.reduce((sum, cell) => sum + cell.count, 0),
    result.metrics.loadCount,
  );
});

test("Eastern spring-forward skips the unobserved hour and business-date grouping is not receipt grouping", () => {
  const result = analyzeWeighIns(
    [
      weighIn(1, {
        business_date: "2026-03-08",
        received_at: "2026-03-08T06:59:59Z",
      }),
      weighIn(2, {
        business_date: "2026-03-08",
        received_at: "2026-03-08T07:00:00Z",
      }),
      weighIn(3, {
        business_date: "2026-03-08",
        received_at: "2026-03-09T04:00:00Z",
      }),
      weighIn(4, {
        business_date: "2026-03-07",
        received_at: "2026-03-08T07:10:00Z",
      }),
    ],
    [],
    { from: "2026-03-08", to: "2026-03-08", groupBy: "day" },
  );
  assert.deepEqual(
    result.receiptHours.filter((cell) => cell.count > 0),
    [
      { weekday: 0, hour: 0, count: 1 },
      { weekday: 6, hour: 1, count: 1 },
      { weekday: 6, hour: 3, count: 1 },
    ],
  );
  assert.equal(result.receiptHours[6 * 24 + 2].count, 0);
  assert.equal(result.timeline[0].count, 3);
});

test("audit reconciles every status by original business date, preserving later void receipts and timestamp precision", () => {
  const result = analyzeWeighIns(
    [
      weighIn(1, {
        weight_lb: 10,
        business_date: "2026-11-02",
        received_at: "2026-11-20T15:00:00.123455Z",
      }),
      weighIn(2, {
        weight_lb: 20,
        business_date: "2026-11-05",
        received_at: "2026-11-20T10:00:00.123454-05:00",
      }),
      voided(3, {
        weight_lb: 100,
        business_date: "2026-11-01",
        received_at: "2026-11-20T10:00:00.123456-05:00",
      }),
      voided(4, {
        weight_lb: 200,
        business_date: "2026-11-08",
        received_at: "2026-11-19T23:00:00Z",
      }),
      voided(5, {
        weight_lb: 900,
        business_date: "2026-10-31",
        received_at: "2026-12-20T20:00:00Z",
      }),
    ],
    scales,
    november,
  );
  assert.deepEqual(result.audit, {
    allCount: 4,
    voidedCount: 2,
    voidRate: 50,
    allWeight: 330,
    voidedWeight: 300,
    recordedWeight: 30,
    lastReceivedAt: "2026-11-20T10:00:00.123456-05:00",
    firstDate: "2026-11-01",
    lastDate: "2026-11-08",
  });
  assert.equal(
    result.audit.allCount,
    result.metrics.loadCount + result.audit.voidedCount,
  );
  assert.equal(
    result.audit.allWeight,
    result.audit.recordedWeight + result.audit.voidedWeight,
  );
  assert.equal(result.audit.recordedWeight, result.metrics.totalWeight);
  assert.equal(
    result.scales.reduce((sum, scale) => sum + scale.voidedWeight, 0),
    result.audit.voidedWeight,
  );
  assert.equal(result.scales[0].lastReceivedAt, result.audit.lastReceivedAt);
  assert.equal(result.metrics.recordedDays, 2);
});
