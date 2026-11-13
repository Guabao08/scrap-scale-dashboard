import { useEffect, useMemo, useState } from "react";
import type { ScaleRow, WeighIn } from "../lib/data";
const time = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  dateStyle: "medium",
  timeStyle: "medium",
});
export default function HistoryView({
  rows,
  scales,
  onVoid,
  onExport,
}: {
  rows: WeighIn[];
  scales: ScaleRow[];
  onVoid: (id: string, reason: string) => Promise<void>;
  onExport: (rows: WeighIn[]) => void;
}) {
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState("all"),
    [sort, setSort] = useState("received-desc"),
    [minWeight, setMinWeight] = useState(""),
    [maxWeight, setMaxWeight] = useState(""),
    [page, setPage] = useState(0),
    [voidId, setVoidId] = useState(""),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const scaleNames = useMemo(
    () => new Map(scales.map((scale) => [scale.scale_id, scale.name])),
    [scales],
  );
  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    const matching = rows.filter((row) =>
      (status === "all" || row.status === status) &&
      (minWeight === "" || row.weight_lb >= Number(minWeight)) &&
      (maxWeight === "" || row.weight_lb <= Number(maxWeight)) &&
      [row.event_id, row.scale_id, row.void_reason ?? "", scaleNames.get(row.scale_id) ?? ""]
        .some((value) => value.toLowerCase().includes(search)),
    );
    return matching.sort((a, b) => {
      let difference = 0;
      if (sort.startsWith("weight")) difference = a.weight_lb - b.weight_lb;
      else if (sort.startsWith("scale")) difference = (scaleNames.get(a.scale_id) ?? a.scale_id).localeCompare(scaleNames.get(b.scale_id) ?? b.scale_id);
      else if (sort.startsWith("status")) difference = a.status.localeCompare(b.status);
      else difference = Date.parse(a.received_at) - Date.parse(b.received_at);
      return (sort.endsWith("desc") ? -difference : difference) || a.event_id.localeCompare(b.event_id);
    });
  }, [rows, scaleNames, status, query, sort, minWeight, maxWeight]);
  useEffect(() => {
    setPage(0);
  }, [query, status, sort, minWeight, maxWeight]);
  const pages = Math.max(1, Math.ceil(filtered.length / 50));
  useEffect(() => {
    setPage((value) => Math.min(value, pages - 1));
  }, [pages]);
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>All measurements in selected period</h2>
          <p className="panel-subtitle">
            All statuses retain their original weight and receipt date. Voided
            records are excluded from operational totals.
          </p>
        </div>
      </div>
      <div className="history-controls">
        <label>
          Search events, scales or reasons
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Event ID, scale or reason"
          />
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All statuses</option>
            <option value="recorded">Recorded</option>
            <option value="voided">Voided</option>
          </select>
        </label>
        <label>
          Minimum weight (lb)
          <input type="number" min="0" step="any" value={minWeight} onChange={(e) => setMinWeight(e.target.value)} placeholder="No minimum" />
        </label>
        <label>
          Maximum weight (lb)
          <input type="number" min="0" step="any" value={maxWeight} onChange={(e) => setMaxWeight(e.target.value)} placeholder="No maximum" />
        </label>
        <label>
          Sort by
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="received-desc">Newest received</option>
            <option value="received-asc">Oldest received</option>
            <option value="weight-desc">Heaviest first</option>
            <option value="weight-asc">Lightest first</option>
            <option value="scale-asc">Scale A–Z</option>
            <option value="scale-desc">Scale Z–A</option>
            <option value="status-asc">Status A–Z</option>
            <option value="status-desc">Status Z–A</option>
          </select>
        </label>
        <button className="button-secondary" onClick={() => { setQuery(""); setStatus("all"); setMinWeight(""); setMaxWeight(""); setSort("received-desc"); }}>
          Reset table filters
        </button>
        <button
          className="button-secondary"
          disabled={!filtered.length}
          onClick={() => onExport(filtered)}
        >
          Export matching results
        </button>
      </div>
      <p className="subtle-note">
        {filtered.length} matching records · 50 per page. Matching-results
        export includes all matching pages.
      </p>
      <div className="table-scroll">
        <table className="report-table">
          <thead>
            <tr>
              <th>Received at (ET)</th>
              <th>Scale / event</th>
              <th>Weight (lb)</th>
              <th>Status / audit</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(page * 50, (page + 1) * 50).map((row) => (
              <tr key={row.event_id}>
                <td>
                  {time.format(new Date(row.received_at))}
                  <small>Business date: {row.business_date}</small>
                </td>
                <td>
                  {scaleNames.get(row.scale_id) ?? row.scale_id}
                  <small>{row.scale_id}</small>
                  <code>{row.event_id}</code>
                </td>
                <td>
                  {row.weight_lb.toLocaleString("en-US", {
                    maximumFractionDigits: 2,
                  })}
                </td>
                <td>
                  <span className={`status-badge ${row.status}`}>
                    {row.status}
                  </span>
                  {row.status === "voided" && (
                    <>
                      <small>{row.void_reason}</small>
                      <small>
                        {row.voided_at
                          ? time.format(new Date(row.voided_at))
                          : ""}{" "}
                        ET
                      </small>
                      <code>By: {row.voided_by}</code>
                    </>
                  )}
                </td>
                <td>
                  {row.status === "recorded" && (
                    <button
                      className="button-link"
                      onClick={() => {
                        setVoidId(row.event_id);
                        setReason("");
                        setError("");
                      }}
                    >
                      Void record
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!filtered.length && (
        <p className="empty-state">No matching weigh-ins for this selection.</p>
      )}
      <div className="pagination">
        <button
          className="button-secondary"
          disabled={page === 0}
          onClick={() => setPage((p) => p - 1)}
        >
          Previous
        </button>
        <span>
          Page {page + 1} of {pages}
        </span>
        <button
          className="button-secondary"
          disabled={page + 1 >= pages}
          onClick={() => setPage((p) => p + 1)}
        >
          Next
        </button>
      </div>
      {voidId && (
        <form
          className="void-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              await onVoid(voidId, reason.trim());
              setVoidId("");
            } catch (e) {
              setError(
                e && typeof e === "object" && "message" in e
                  ? String(e.message)
                  : "Could not void record.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <h3>Void event {voidId}</h3>
          <p>
            This excludes the weight from reports but preserves the record and
            audit trail.
          </p>
          <label>
            Required reason
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="error-notice">
              {error}
            </p>
          )}
          <div className="toolbar-actions">
            <button className="button-danger" disabled={busy || !reason.trim()}>
              {busy ? "Saving…" : "Confirm void"}
            </button>
            <button
              type="button"
              className="button-secondary"
              disabled={busy}
              onClick={() => setVoidId("")}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
