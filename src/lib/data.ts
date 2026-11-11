import type { SupabaseClient } from '@supabase/supabase-js'

export interface ScaleRow {
  scale_id: string
  name: string
  enabled: boolean
}

export interface WeighIn {
  event_id: string
  scale_id: string
  weight_lb: number
  received_at: string
  business_date: string
  status: 'recorded' | 'voided'
  voided_at: string | null
  voided_by: string | null
  void_reason: string | null
}

export interface WeighInFilters {
  from: string
  to: string
  /** Empty string includes every scale, including disabled historical scales. */
  scaleId: string
}

export interface WeighInSummary {
  total: number
  count: number
  average: number
  largest: number
  voidedCount: number
  days: Array<{ date: string; weight: number; count: number }>
}

const PAGE_SIZE = 500
const MAX_WEIGHT_LB = 10_000
const SCALE_COLUMNS = 'scale_id,name,enabled'
const WEIGH_IN_COLUMNS = 'event_id,scale_id,weight_lb,received_at,business_date,status,voided_at,voided_by,void_reason'
const EVENT_ID = /^[0-9a-f]{32}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TIMESTAMP = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/

function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function isTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = TIMESTAMP.exec(value)
  return match !== null && isDate(match[1]) && Number.isFinite(Date.parse(value))
}

function isNonblank(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function record(value: unknown, context: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`Invalid ${context}: expected a database row.`)
  }
  return value as Record<string, unknown>
}

function parseScale(value: unknown): ScaleRow {
  const row = record(value, 'scale')
  if (!isNonblank(row.scale_id) || !isNonblank(row.name) || typeof row.enabled !== 'boolean') {
    throw new Error('Invalid scale data: expected scale_id, name, and enabled.')
  }
  return { scale_id: row.scale_id, name: row.name, enabled: row.enabled }
}

function parseWeighIn(value: unknown): WeighIn {
  const row = record(value, 'weigh-in')
  if (typeof row.event_id !== 'string' || !EVENT_ID.test(row.event_id)
    || !isNonblank(row.scale_id)
    || typeof row.weight_lb !== 'number' || !Number.isFinite(row.weight_lb)
    || row.weight_lb <= 0 || row.weight_lb > MAX_WEIGHT_LB
    || !isTimestamp(row.received_at) || !isDate(row.business_date)
    || (row.status !== 'recorded' && row.status !== 'voided')) {
    throw new Error('Invalid weigh-in data: event, scale, weight, date, or status does not match the database contract.')
  }
  if (row.status === 'recorded') {
    if (row.voided_at !== null || row.voided_by !== null || row.void_reason !== null) {
      throw new Error(`Invalid recorded weigh-in ${row.event_id}: unexpected void audit fields.`)
    }
    return {
      event_id: row.event_id, scale_id: row.scale_id, weight_lb: row.weight_lb,
      received_at: row.received_at, business_date: row.business_date, status: row.status,
      voided_at: null, voided_by: null, void_reason: null,
    }
  }
  if (!isTimestamp(row.voided_at) || typeof row.voided_by !== 'string'
    || !UUID.test(row.voided_by) || !isNonblank(row.void_reason)) {
    throw new Error(`Invalid voided weigh-in ${row.event_id}: missing or invalid void audit fields.`)
  }
  return {
    event_id: row.event_id, scale_id: row.scale_id, weight_lb: row.weight_lb,
    received_at: row.received_at, business_date: row.business_date, status: row.status,
    voided_at: row.voided_at, voided_by: row.voided_by, void_reason: row.void_reason,
  }
}

/** Reads all scales; disabled scales remain available for historical filtering. */
export async function fetchScales(client: SupabaseClient): Promise<ScaleRow[]> {
  const rows: ScaleRow[] = []
  let cursor: string | undefined
  for (;;) {
    let query = client.from('scales').select(SCALE_COLUMNS)
      .order('scale_id', { ascending: true }).limit(PAGE_SIZE)
    if (cursor !== undefined) query = query.gt('scale_id', cursor)
    const { data, error } = await query
    if (error) throw new Error(`Could not load scales: ${error.message}`)
    if (!Array.isArray(data)) throw new Error('Invalid scales response: expected rows.')
    // Continue even after a short page: a server may enforce a smaller page cap.
    if (data.length === 0) return rows
    const page = data.map(parseScale)
    const next = page[page.length - 1].scale_id
    if (next === cursor) throw new Error('Scale pagination did not advance.')
    rows.push(...page)
    cursor = next
  }
}

/**
 * Reads every matching row newest first. The immutable timestamp + event ID
 * cursor avoids offset-page shifts when a device inserts during the request.
 * It is not a transaction snapshot: a later refresh includes newly arrived rows.
 */
export async function fetchWeighIns(client: SupabaseClient, filters: WeighInFilters): Promise<WeighIn[]> {
  if (!isDate(filters.from) || !isDate(filters.to) || filters.from > filters.to) {
    throw new Error('Choose a valid business-date range with the start on or before the end.')
  }
  if (typeof filters.scaleId !== 'string') throw new Error('Invalid scale filter.')
  const rows: WeighIn[] = []
  let cursor: WeighIn | undefined
  for (;;) {
    let query = client.from('weigh_ins').select(WEIGH_IN_COLUMNS)
      .gte('business_date', filters.from).lte('business_date', filters.to)
      .order('received_at', { ascending: false }).order('event_id', { ascending: false })
      .limit(PAGE_SIZE)
    if (filters.scaleId !== '') query = query.eq('scale_id', filters.scaleId)
    if (cursor !== undefined) {
      // Both cursor values passed strict validation before entering filter syntax.
      query = query.or(`received_at.lt.${cursor.received_at},and(received_at.eq.${cursor.received_at},event_id.lt.${cursor.event_id})`)
    }
    const { data, error } = await query
    if (error) throw new Error(`Could not load weigh-ins: ${error.message}`)
    if (!Array.isArray(data)) throw new Error('Invalid weigh-ins response: expected rows.')
    if (data.length === 0) return rows
    const page = data.map(parseWeighIn)
    const next = page[page.length - 1]
    if (cursor !== undefined && next.event_id === cursor.event_id && next.received_at === cursor.received_at) {
      throw new Error('Weigh-in pagination did not advance.')
    }
    rows.push(...page)
    cursor = next
  }
}

/** All amounts are pounds; voided events contribute only to voidedCount. */
export function summarizeWeighIns(rows: readonly WeighIn[]): WeighInSummary {
  let total = 0
  let count = 0
  let largest = 0
  let voidedCount = 0
  const days = new Map<string, { date: string; weight: number; count: number }>()
  for (const row of rows) {
    if (row.status === 'voided') {
      voidedCount++
      continue
    }
    total += row.weight_lb
    count++
    largest = Math.max(largest, row.weight_lb)
    const day = days.get(row.business_date)
    if (day) {
      day.weight += row.weight_lb
      day.count++
    } else {
      days.set(row.business_date, { date: row.business_date, weight: row.weight_lb, count: 1 })
    }
  }
  return {
    total, count, average: count === 0 ? 0 : total / count, largest, voidedCount,
    days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
  }
}

function csvCell(value: string | number | null): string {
  let text = value === null ? '' : String(value)
  // Quoting alone does not stop spreadsheet formulas, even after leading spaces.
  if (/^[\s\uFEFF]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

function utcTimestamp(value: string): string {
  const match = TIMESTAMP.exec(value)
  if (!match || !isTimestamp(value)) throw new Error('Cannot export an invalid timestamp.')
  // Preserve PostgreSQL microseconds while converting any explicit offset to UTC.
  return `${new Date(value).toISOString().slice(0, 19)}${match[2] ?? ''}Z`
}

/** RFC 4180 CSV, UTC receipt/audit timestamps, ET business dates, no unit conversion. */
export function buildCsv(rows: readonly WeighIn[]): string {
  const lines = [WEIGH_IN_COLUMNS.split(',').map(csvCell).join(',')]
  for (const row of rows) {
    const values = [
      row.event_id, row.scale_id, row.weight_lb, utcTimestamp(row.received_at),
      row.business_date, row.status, row.voided_at === null ? null : utcTimestamp(row.voided_at),
      row.voided_by, row.void_reason,
    ]
    lines.push(values.map(csvCell).join(','))
  }
  return `${lines.join('\r\n')}\r\n`
}
