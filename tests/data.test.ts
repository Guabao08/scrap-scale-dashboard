import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCsv, type WeighIn } from '../src/lib/data.ts'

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
