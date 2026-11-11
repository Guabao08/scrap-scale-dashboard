import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCsv, summarizeWeighIns, type WeighIn } from '../src/lib/data.ts'

function weighIn(number: number, overrides: Partial<WeighIn> = {}): WeighIn {
  return {
    event_id: number.toString(16).padStart(32, '0'),
    scale_id: 'lara-scale-01',
    weight_lb: 1,
    received_at: '2026-11-12T00:30:00.123456+00:00',
    business_date: '2026-11-11',
    status: 'recorded',
    voided_at: null,
    voided_by: null,
    void_reason: null,
    ...overrides,
  }
}

function voided(number: number, overrides: Partial<WeighIn> = {}): WeighIn {
  return weighIn(number, {
    status: 'voided',
    voided_at: '2026-11-12T01:00:00+00:00',
    voided_by: '7fdce919-6681-462c-91f1-efaf3b69b3ca',
    void_reason: 'Accidental duplicate load',
    ...overrides,
  })
}

test('aggregates pounds across business dates, excluding voids and keeping exact weight limits', () => {
  const rows = [
    weighIn(1, { business_date: '2026-11-11', weight_lb: 10_000 }),
    voided(2, { business_date: '2026-11-10', weight_lb: 9_999 }),
    weighIn(3, { business_date: '2026-11-10', weight_lb: 0.125 }),
    weighIn(4, { business_date: '2026-11-10', weight_lb: 1.875 }),
    voided(5, { business_date: '2026-11-09', weight_lb: 100 }),
  ]
  const before = structuredClone(rows)
  assert.deepEqual(summarizeWeighIns(rows), {
    total: 10_002,
    count: 3,
    average: 3_334,
    largest: 10_000,
    voidedCount: 2,
    days: [
      { date: '2026-11-10', weight: 2, count: 2 },
      { date: '2026-11-11', weight: 10_000, count: 1 },
    ],
  })
  assert.deepEqual(rows, before, 'aggregation must not reorder or alter input rows')
})

test('uses server business dates across Eastern midnight, year end, and DST boundaries', () => {
  const rows = [
    weighIn(1, { received_at: '2027-01-01T04:59:59Z', business_date: '2026-12-31', weight_lb: 2 }),
    weighIn(2, { received_at: '2027-01-01T05:00:00Z', business_date: '2027-01-01', weight_lb: 3 }),
    weighIn(3, { received_at: '2026-11-01T05:30:00Z', business_date: '2026-11-01', weight_lb: 4 }),
    weighIn(4, { received_at: '2026-11-01T06:30:00Z', business_date: '2026-11-01', weight_lb: 5 }),
    weighIn(5, { received_at: '2026-03-08T06:59:59Z', business_date: '2026-03-08', weight_lb: 6 }),
    weighIn(6, { received_at: '2026-03-08T07:00:00Z', business_date: '2026-03-08', weight_lb: 7 }),
  ]
  assert.deepEqual(summarizeWeighIns(rows).days, [
    { date: '2026-03-08', weight: 13, count: 2 },
    { date: '2026-11-01', weight: 9, count: 2 },
    { date: '2026-12-31', weight: 2, count: 1 },
    { date: '2027-01-01', weight: 3, count: 1 },
  ])
})

test('empty and all-voided periods have finite zero-valued KPIs and no invented daily events', () => {
  const empty = { total: 0, count: 0, average: 0, largest: 0, voidedCount: 0, days: [] }
  assert.deepEqual(summarizeWeighIns([]), empty)
  assert.deepEqual(summarizeWeighIns([voided(1), voided(2)]), { ...empty, voidedCount: 2 })
})

test('a single fractional event has no unit conversion or intermediate rounding', () => {
  const summary = summarizeWeighIns([weighIn(1, { weight_lb: 0.0625 })])
  assert.equal(summary.total, 0.0625)
  assert.equal(summary.average, 0.0625)
  assert.equal(summary.largest, 0.0625)
  assert.deepEqual(summary.days, [{ date: '2026-11-11', weight: 0.0625, count: 1 }])
})

const csvHeader = '"event_id","scale_id","weight_lb","received_at","business_date","status","voided_at","voided_by","void_reason"\r\n'

test('CSV preserves exact event IDs, pounds, Eastern business dates, and UTC microseconds', () => {
  const row = weighIn(1, {
    received_at: '2026-11-12T00:30:15.123456-05:00',
    business_date: '2026-11-12',
    weight_lb: 0.0625,
  })
  assert.equal(buildCsv([row]), csvHeader
    + '"00000000000000000000000000000001","lara-scale-01","0.0625","2026-11-12T05:30:15.123456Z","2026-11-12","recorded","","",""\r\n')
  assert.equal(buildCsv([]), csvHeader)
})

test('CSV includes voided events and audit fields with commas, quotes, and embedded newlines', () => {
  const row = voided(0xabcdef, {
    scale_id: 'loading, "dock"',
    weight_lb: 125.5,
    voided_at: '2026-11-11T20:00:00-05:00',
    void_reason: 'Wrong bin, "confirmed"\nKept for audit',
  })
  assert.equal(buildCsv([row]), csvHeader
    + '"00000000000000000000000000abcdef","loading, ""dock""","125.5","2026-11-12T00:30:00.123456Z","2026-11-11","voided","2026-11-12T01:00:00Z","7fdce919-6681-462c-91f1-efaf3b69b3ca","Wrong bin, ""confirmed""\nKept for audit"\r\n')
})

test('CSV neutralizes formula prefixes, leading whitespace, and control characters', () => {
  for (const malicious of ['=1+1', '+SUM(1,2)', '-1+2', '@SUM(A1)', '  =1', '\t=1', '\r=1', '\n=1']) {
    const row = voided(1, { scale_id: malicious, void_reason: malicious })
    const csv = buildCsv([row])
    const escaped = `"'${malicious.replaceAll('"', '""')}"`
    assert.ok(csv.includes(`,${escaped},`), `scale formula was not neutralized: ${JSON.stringify(malicious)}`)
    assert.ok(csv.endsWith(`,${escaped}\r\n`), `reason formula was not neutralized: ${JSON.stringify(malicious)}`)
  }
})
