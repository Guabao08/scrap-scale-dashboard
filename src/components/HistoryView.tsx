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
    [page, setPage] = useState(0),
    [voidId, setVoidId] = useState(""),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const filtered = useMemo(
    () =>
      rows.filter(
        (row) =>
          (status === "all" || row.status === status) &&
          [
            row.event_id,
            row.scale_id,
            row.void_reason ?? "",
            scales.find((s) => s.scale_id === row.scale_id)?.name ?? "",
          ].some((value) => value.toLowerCase().includes(query.toLowerCase())),
      ),
    [rows, scales, status, query],
  );
  useEffect(() => {
    setPage(0);
  }, [query, status]);
  const pages = Math.max(1, Math.ceil(filtered.length / 50));
  useEffect(() => {
    setPage((value) => Math.min(value, pages - 1));
  }, [pages]);
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Weigh-in ledger</h2>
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
                  {scales.find((s) => s.scale_id === row.scale_id)?.name ??
                    row.scale_id}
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
