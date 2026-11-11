import { useEffect, useState } from 'react'
import { createClient, type Session } from '@supabase/supabase-js'
import { Scale, LogOut, RefreshCw, Download, CheckCircle2 } from 'lucide-react'
import { fetchScales, fetchWeighIns, summarizeWeighIns, buildCsv, type WeighIn, type ScaleRow } from './lib/data'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const db = url && key ? createClient(url, key) : null
const zone = 'America/New_York'
const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
const receiptFormat = new Intl.DateTimeFormat('en-US', { timeZone: zone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })
const pounds = (weight: number) => weight.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const pageSize = 50

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [from, setFrom] = useState(() => dateFormat.format(new Date()))
  const [to, setTo] = useState(() => dateFormat.format(new Date()))
  const [scaleId, setScaleId] = useState('')
  const [scales, setScales] = useState<ScaleRow[]>([])
  const [rows, setRows] = useState<WeighIn[]>([])
  const [loadedKey, setLoadedKey] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  const [page, setPage] = useState(0)
  const [voidId, setVoidId] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const selection = `${from}|${to}|${scaleId}`
  const validRange = Boolean(from && to && from <= to)
  const ready = loadedKey === selection && validRange

  useEffect(() => {
    if (!db) return
    let active = true
    db.auth.getSession().then(({ data, error }) => {
      if (!active) return
      setSession(data.session)
      setAuthReady(true)
      if (error) setError(error.message)
    }).catch(() => { if (active) { setAuthReady(true); setError('Could not restore sign-in. Please sign in again.') } })
    const { data } = db.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      if (!next) { setRows([]); setScales([]); setLoadedKey(''); setRefreshedAt(null) }
    })
    return () => { active = false; data.subscription.unsubscribe() }
  }, [])

  useEffect(() => { setPage(0); setVoidId(null); setReason('') }, [selection])

  useEffect(() => {
    if (!session || !db || !validRange) return
    let stopped = false
    let timer: number
    async function refresh() {
      if (!db) return
      setRefreshing(true)
      try {
        const [nextScales, nextRows] = await Promise.all([
          fetchScales(db), fetchWeighIns(db, { from, to, scaleId }),
        ])
        if (!stopped) {
          setScales(nextScales); setRows(nextRows); setLoadedKey(selection)
          setRefreshedAt(new Date().toISOString()); setError('')
        }
      } catch (e) {
        if (!stopped) setError(`Could not refresh weigh-ins. ${e && typeof e === 'object' && 'message' in e ? String(e.message) : String(e)}. Check your connection and retry.`)
      } finally {
        if (!stopped) { setRefreshing(false); timer = window.setTimeout(refresh, 5000) }
      }
    }
    void refresh()
    return () => { stopped = true; clearTimeout(timer) }
  }, [session, from, to, scaleId, selection, revision, validRange])

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!db) return
    const form = new FormData(event.currentTarget)
    setBusy(true); setError('')
    try {
      const { error } = await db.auth.signInWithPassword({ email: String(form.get('email')), password: String(form.get('password')) })
      if (error) throw error
    } catch (e) { setError(e && typeof e === 'object' && 'message' in e ? String(e.message) : 'Could not sign in. Check your connection and try again.') }
    finally { setBusy(false) }
  }

  async function voidWeighIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!db || !voidId || !reason.trim()) return
    setBusy(true)
    try {
      const { error } = await db.rpc('void_weigh_in', { p_event_id: voidId, p_reason: reason.trim() })
      if (error) throw error
      setVoidId(null); setReason(''); setRevision(value => value + 1)
    } catch (e) { setError(`Could not void weigh-in. ${e && typeof e === 'object' && 'message' in e ? String(e.message) : String(e)}`) }
    finally { setBusy(false) }
  }

  function exportCsv() {
    if (!ready) return
    const objectUrl = URL.createObjectURL(new Blob(['\uFEFF', buildCsv(rows)], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = objectUrl; link.download = `weigh-ins-${from}-to-${to}.csv`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  }

  if (!db) return <main className="login"><Scale size={32}/><h1>Connect your weigh-in workspace</h1><p>Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY for the separate scale database, then restart or redeploy.</p><p>Apply the included SQL migration first. Setup instructions are in README.md.</p></main>
  if (!authReady) return <main className="login" role="status">Loading your workspace…</main>
  if (!session) return <main className="login"><div className="brand-mark"><Scale/></div><h1>Scrap Exchange Scale</h1><p>Sign in to review weights uploaded by your scale.</p><form onSubmit={signIn}><label>Email<input name="email" type="email" autoComplete="username" required/></label><label>Password<input name="password" type="password" autoComplete="current-password" required/></label>{error && <p role="alert" className="error">{error}</p>}<button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button></form></main>

  const selectedRows = ready ? rows : []
  const summary = summarizeWeighIns(selectedRows)
  const pages = Math.max(1, Math.ceil(selectedRows.length / pageSize))
  const currentPage = Math.min(page, pages - 1)
  const visibleRows = selectedRows.slice(currentPage * pageSize, (currentPage + 1) * pageSize)
  const maxDailyWeight = Math.max(1, ...summary.days.map(day => day.weight))
  const latest = selectedRows[0]

  return <main className="shell">
    <header className="topbar"><div className="brand"><span className="brand-mark"><Scale size={23}/></span><div><strong>Scrap Exchange</strong><span>Weigh-in workspace</span></div></div><div className="account"><span>{session.user.email}</span><button className="secondary icon" aria-label="Sign out" disabled={busy} onClick={async () => { const { error } = await db.auth.signOut(); if (error) setError(error.message) }}><LogOut size={18}/></button></div></header>
    <section className="heading"><div><h1>Scale weigh-ins</h1><p>Recorded weights, ready for reporting.</p></div><span className="muted">Pounds · Eastern business dates</span></section>
    <div className="stream-note"><CheckCircle2 size={19}/><p>Your scale uploads stable weigh-ins automatically. This app shows saved events, not live weight or device connection status.</p></div>
    <section aria-label="Report filters" className="filters"><label>From<input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)}/></label><label>To<input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)}/></label><label>Scale<select value={scaleId} onChange={e => setScaleId(e.target.value)}><option value="">All scales</option>{scales.map(scale => <option key={scale.scale_id} value={scale.scale_id}>{scale.name}{!scale.enabled ? ' (disabled)' : ''}</option>)}</select></label><div className="filter-shortcuts"><button className="secondary" onClick={() => { const today = dateFormat.format(new Date()); setFrom(today); setTo(today) }}>Today</button><button className="secondary" onClick={() => { const today = dateFormat.format(new Date()); setFrom(`${today.slice(0, 7)}-01`); setTo(today) }}>This month</button></div></section>
    {!validRange && <p className="error" role="alert">Choose a valid date range. The start date must be on or before the end date.</p>}
    {error && <div className="error" role="alert"><span>{error}{ready && ' Showing the last successful snapshot; totals may be outdated.'}</span><button className="secondary" onClick={() => setRevision(value => value + 1)}>Retry</button></div>}
    <div className="report-heading"><p className="muted">{refreshing ? 'Refreshing…' : refreshedAt && ready ? `Last refreshed ${receiptFormat.format(new Date(refreshedAt))} ET · checks every 5 seconds` : 'Waiting for report data'}</p><div className="actions"><button className="secondary" disabled={refreshing || !validRange} onClick={() => setRevision(value => value + 1)}><RefreshCw size={16}/>Refresh</button><button className="secondary" disabled={!ready || rows.length === 0} onClick={exportCsv}><Download size={16}/>Export CSV</button></div></div>
    <dl className="stats report-stats"><div><dt>Total weight</dt><dd>{ready ? `${pounds(summary.total)} lb` : '—'}</dd></div><div><dt>Recorded weigh-ins</dt><dd>{ready ? summary.count : '—'}</dd></div><div><dt>Average weight</dt><dd>{ready && summary.count ? `${pounds(summary.average)} lb` : '—'}</dd></div><div><dt>Largest weigh-in</dt><dd>{ready && summary.count ? `${pounds(summary.largest)} lb` : '—'}</dd></div></dl>
    <p className="muted">One weigh-in is one scale load—not necessarily one donation. Voided events are excluded from all metrics.</p>
    {ready && summary.days.length > 0 && <section className="daily" aria-labelledby="trend-title"><div className="section-title"><h2 id="trend-title">Weight by day</h2><span className="muted">Recorded events · lb</span></div><div className="daily-scroll"><table><thead><tr><th>Business date</th><th>Weight</th><th className="numeric">Weigh-ins</th></tr></thead><tbody>{summary.days.map(day => <tr key={day.date}><td>{day.date}</td><td><div className="daily-value"><span className="day-bar" aria-hidden="true" style={{ width: `${100 * day.weight / maxDailyWeight}%` }}/><strong>{pounds(day.weight)} lb</strong></div></td><td className="numeric">{day.count}</td></tr>)}</tbody></table></div></section>}
    <section className="history" aria-labelledby="history-title"><div className="section-title"><div><h2 id="history-title">Weigh-in history</h2><p className="muted">{latest ? `Most recent receipt in this selection: ${receiptFormat.format(new Date(latest.received_at))} ET` : 'Server receipt times; the sketch does not send capture timestamps.'}</p></div>{ready && <span className="muted">{summary.voidedCount} voided</span>}</div>
      {!ready ? <p role="status">{validRange ? 'Loading selected dates…' : 'Select dates to load weigh-ins.'}</p> : !rows.length ? <div className="empty"><Scale/><h3>No weigh-ins in this selection</h3><p>Check the dates and scale filter. A new stable load appears after the Arduino uploads it to Supabase.</p></div> : <><div className="table-scroll"><table><thead><tr><th>Received (ET)</th><th>Scale / event ID</th><th className="numeric">Weight (lb)</th><th>Status / audit</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{visibleRows.map(row => <tr key={row.event_id} className={row.status === 'voided' ? 'voided' : ''}><td>{receiptFormat.format(new Date(row.received_at))}<span className="received-note">{row.business_date}</span></td><td>{scales.find(scale => scale.scale_id === row.scale_id)?.name ?? row.scale_id}<span className="event-id">{row.scale_id} · {row.event_id}</span></td><td className="numeric">{pounds(row.weight_lb)}</td><td>{row.status === 'recorded' ? 'Recorded' : <><span>Voided</span><span className="audit-reason">{row.void_reason}</span><span className="received-note">{row.voided_at && receiptFormat.format(new Date(row.voided_at))}</span></>}</td><td>{row.status === 'recorded' && <button className="secondary small" disabled={busy} onClick={() => { setVoidId(row.event_id); setReason('') }}>Void</button>}</td></tr>)}</tbody></table></div><nav className="pagination" aria-label="History pages"><span className="muted">{currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, rows.length)} of {rows.length} events</span><div className="actions"><button className="secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button><button className="secondary" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>Next</button></div></nav></>}
      {voidId && <form className="void-form" onSubmit={voidWeighIn}><h3>Void weigh-in</h3><p>This removes the event from metrics but keeps its audit history. Event: <code>{voidId}</code></p><label>Reason<input name="reason" autoFocus required minLength={1} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} placeholder="For example: calibration weight"/></label><div className="actions"><button type="submit" disabled={busy || !reason.trim()}>{busy ? 'Saving…' : 'Confirm void'}</button><button type="button" className="secondary" disabled={busy} onClick={() => setVoidId(null)}>Cancel</button></div></form>}
    </section>
    <footer>Independent scale records · No writes to Thrift Tracker.<br/>Dates represent receipt in Durham, NC—not the time an offline load was weighed. Container weight is included unless the platform was tared with that container.</footer>
  </main>
}
