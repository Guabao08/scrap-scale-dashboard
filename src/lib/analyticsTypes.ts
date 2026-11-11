export type GroupBy = "day" | "week" | "month";
export type Preset =
  | "today"
  | "yesterday"
  | "this-week"
  | "last-week"
  | "this-month"
  | "last-month"
  | "this-year"
  | "last-year";
export interface Period {
  from: string;
  to: string;
  days: number;
}
export interface MetricSet {
  totalWeight: number;
  loadCount: number;
  meanWeight: number | null;
  medianWeight: number | null;
  minWeight: number | null;
  maxWeight: number | null;
  recordedDays: number;
  lbPerRecordedDay: number | null;
}
export interface TimelinePoint {
  key: string;
  label: string;
  start: string;
  end: string;
  weight: number;
  count: number;
  average: number | null;
}
export interface HistogramBin {
  lower: number;
  upper: number;
  label: string;
  count: number;
}
export interface ScaleSummary {
  scale_id: string;
  name: string;
  enabled: boolean;
  totalWeight: number;
  count: number;
  average: number | null;
  median: number | null;
  share: number | null;
  recordedDays: number;
  lastReceivedAt: string | null;
  voidedCount: number;
  voidedWeight: number;
}
export interface ReceiptHour {
  weekday: number;
  hour: number;
  count: number;
}
export interface AuditSummary {
  allCount: number;
  voidedCount: number;
  voidRate: number | null;
  allWeight: number;
  voidedWeight: number;
  recordedWeight: number;
  lastReceivedAt: string | null;
  firstDate: string | null;
  lastDate: string | null;
}
export interface Analytics {
  metrics: MetricSet;
  timeline: TimelinePoint[];
  histogram: HistogramBin[];
  scales: ScaleSummary[];
  receiptHours: ReceiptHour[];
  audit: AuditSummary;
}
export interface MetricChange {
  difference: number;
  percent: number | null;
}
