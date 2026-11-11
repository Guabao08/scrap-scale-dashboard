import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createClient, type Session } from "@supabase/supabase-js";
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Scale,
} from "lucide-react";
import {
  buildCsv,
  fetchScales,
  fetchWeighIns,
  type ScaleRow,
  type WeighIn,
} from "./lib/data";
import {
  analyzeWeighIns,
  periodFromPreset,
  previousPeriod,
} from "./lib/analytics";
import type { GroupBy, Preset } from "./lib/analyticsTypes";

const AnalyticsPanels = lazy(() => import("./components/AnalyticsPanels"));
const HistoryView = lazy(() => import("./components/HistoryView"));
const DataGuide = lazy(() => import("./components/DataGuide"));
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const db = url && key ? createClient(url, key) : null;
const dateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const receiptFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});
const fullDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "long",
  year: "numeric",
  month: "long",
  day: "numeric",
});
const navigation = [
  {
    id: "dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    group: "Insights",
  },
  { id: "reports", label: "Reports", icon: BarChart3, group: "Insights" },
  { id: "history", label: "Weigh-in History", icon: History, group: "Records" },
  { id: "guide", label: "Data Guide", icon: BookOpen, group: "Help" },
] as const;
type View = (typeof navigation)[number]["id"];
const presets: Array<{ value: Preset; label: string }> = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "this-week", label: "This Week" },
  { value: "last-week", label: "Last Week" },
  { value: "this-month", label: "This Month" },
  { value: "last-month", label: "Last Month" },
  { value: "this-year", label: "This Year" },
  { value: "last-year", label: "Last Year" },
];

export default function App() {
  const today = dateFormat.format(new Date());
  const initialPeriod = periodFromPreset("this-month", today);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState("");
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState(initialPeriod.from);
  const [to, setTo] = useState(initialPeriod.to);
  const [preset, setPreset] = useState("this-month");
  const [scaleId, setScaleId] = useState("");
  const [scales, setScales] = useState<ScaleRow[]>([]);
  const [allRows, setAllRows] = useState<WeighIn[]>([]);
  const [loadedKey, setLoadedKey] = useState("");
  const [loadError, setLoadError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [groupBy, setGroupBy] = useState<GroupBy>("day");
  const [collapsed, setCollapsed] = useState(false);
  const [view, setView] = useState<View>(() => {
    const hash = window.location.hash.slice(1);
    return navigation.find((item) => item.id === hash)?.id ?? "dashboard";
  });
  const main = useRef<HTMLElement>(null);
  const validRange = Boolean(
    /^\d{4}-\d{2}-\d{2}$/.test(from) &&
    /^\d{4}-\d{2}-\d{2}$/.test(to) &&
    from <= to,
  );
  const comparisonPeriod = validRange
    ? previousPeriod(from, to)
    : previousPeriod(today, today);
  const period = { from, to, days: comparisonPeriod.days };
  const selection = `${from}|${to}|${scaleId}`;
  const ready = validRange && loadedKey === selection;

  useEffect(() => {
    if (!db) return;
    let active = true;
    db.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        setSession(data.session);
        setAuthReady(true);
        if (error) setAuthError(error.message);
      })
      .catch(() => {
        if (active) {
          setAuthReady(true);
          setAuthError(
            "Could not restore sign-in. Please try signing in again.",
          );
        }
      });
    const { data } = db.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (!next) {
        setAllRows([]);
        setScales([]);
        setLoadedKey("");
        setRefreshedAt(null);
      }
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    function updateView() {
      setView(
        navigation.find((item) => item.id === window.location.hash.slice(1))
          ?.id ?? "dashboard",
      );
      main.current?.scrollTo({ top: 0 });
      window.scrollTo({ top: 0 });
    }
    window.addEventListener("hashchange", updateView);
    return () => window.removeEventListener("hashchange", updateView);
  }, []);

  useEffect(() => {
    if (!session || !db || !validRange) return;
    let stopped = false;
    let timer: number;
    async function refresh() {
      if (!db) return;
      setRefreshing(true);
      try {
        const [nextScales, nextRows] = await Promise.all([
          fetchScales(db),
          fetchWeighIns(db, { from: comparisonPeriod.from, to, scaleId }),
        ]);
        if (!stopped) {
          setScales(nextScales);
          setAllRows(nextRows);
          setLoadedKey(selection);
          setRefreshedAt(new Date().toISOString());
          setLoadError("");
        }
      } catch (error) {
        if (!stopped)
          setLoadError(
            `Could not refresh weigh-ins. ${error && typeof error === "object" && "message" in error ? String(error.message) : String(error)}`,
          );
      } finally {
        if (!stopped) {
          setRefreshing(false);
          timer = window.setTimeout(refresh, 5000);
        }
      }
    }
    void refresh();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [
    session,
    validRange,
    selection,
    comparisonPeriod.from,
    to,
    scaleId,
    revision,
  ]);

  const rows = useMemo(
    () =>
      ready
        ? allRows.filter(
            (row) => row.business_date >= from && row.business_date <= to,
          )
        : [],
    [ready, allRows, from, to],
  );
  const selectedScales = useMemo(
    () =>
      scaleId ? scales.filter((scale) => scale.scale_id === scaleId) : scales,
    [scales, scaleId],
  );
  const analysis = useMemo(
    () =>
      analyzeWeighIns(rows, selectedScales, {
        from: validRange ? from : today,
        to: validRange ? to : today,
        groupBy,
      }),
    [rows, selectedScales, from, to, groupBy, validRange, today],
  );
  const previous = useMemo(
    () =>
      analyzeWeighIns(ready ? allRows : [], selectedScales, {
        from: comparisonPeriod.from,
        to: comparisonPeriod.to,
        groupBy,
      }),
    [
      allRows,
      ready,
      selectedScales,
      comparisonPeriod.from,
      comparisonPeriod.to,
      groupBy,
    ],
  );

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setAuthError("");
    try {
      const { error } = await db.auth.signInWithPassword({
        email: String(form.get("email")),
        password: String(form.get("password")),
      });
      if (error) throw error;
    } catch (error) {
      setAuthError(
        error && typeof error === "object" && "message" in error
          ? String(error.message)
          : "Could not sign in. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function voidWeighIn(eventId: string, reason: string) {
    if (!db) throw new Error("The workspace is not configured.");
    const { error } = await db.rpc("void_weigh_in", {
      p_event_id: eventId,
      p_reason: reason,
    });
    if (error) throw error;
    setRevision((value) => value + 1);
  }

  function exportRows(selectedRows: readonly WeighIn[]) {
    if (!ready) return;
    const objectUrl = URL.createObjectURL(
      new Blob(["\uFEFF", buildCsv(selectedRows)], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = `weigh-ins-${from}-to-${to}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  function selectScale(id: string) {
    setScaleId(id);
    window.location.hash = "history";
  }

  if (!db)
    return (
      <main className="login-shell">
        <div className="login-card">
          <img
            className="login-logo"
            src="/scrap-logo.webp"
            alt="The Scrap Exchange"
          />
          <h1>Connect your scale workspace</h1>
          <p>
            Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY for the
            independent scale database, then restart or redeploy.
          </p>
          <p>Apply the included migration first. See README.md for setup.</p>
        </div>
      </main>
    );
  if (!authReady)
    return (
      <main className="login-shell" role="status">
        Loading your workspace…
      </main>
    );
  if (!session)
    return (
      <main className="login-shell">
        <div className="login-card">
          <img
            className="login-logo"
            src="/scrap-logo.webp"
            alt="The Scrap Exchange"
          />
          <h1>Scale Tracker</h1>
          <p>Sign in to your independent weigh-in workspace.</p>
          <form onSubmit={signIn}>
            <label>
              Email
              <input
                name="email"
                type="email"
                autoComplete="username"
                required
              />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            {authError && (
              <p className="error-notice" role="alert">
                {authError}
              </p>
            )}
            <button type="submit" className="button-primary" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>
          <p className="login-help">
            Use an account provisioned in this scale app’s Supabase project.
            Thrift Tracker accounts are separate.
          </p>
        </div>
      </main>
    );

  const currentNavigation = navigation.find((item) => item.id === view)!;
  return (
    <div className={`app-layout ${collapsed ? "nav-collapsed" : ""}`}>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          main.current?.focus();
        }}
      >
        Skip to content
      </a>
      <aside className="sidebar" aria-label="Main navigation">
        <div className="sidebar-brand">
          <a href="#dashboard" aria-label="Scale Tracker dashboard">
            <img src="/scrap-logo.webp" alt="The Scrap Exchange" />
            <span>Scale Tracker</span>
          </a>
          <button
            className="collapse-button"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
          >
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>
        <nav>
          {["Insights", "Records", "Help"].map((group) => (
            <div className="nav-group" key={group}>
              <h2>{group}</h2>
              {navigation
                .filter((item) => item.group === group)
                .map((item) => (
                  <a
                    className={view === item.id ? "active" : ""}
                    href={`#${item.id}`}
                    key={item.id}
                    aria-current={view === item.id ? "page" : undefined}
                    title={collapsed ? item.label : undefined}
                  >
                    <item.icon size={20} />
                    <span>{item.label}</span>
                  </a>
                ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <Scale size={18} />
          <span>
            Independent scale records
            <br />
            <small>Not connected to Thrift Tracker</small>
          </span>
        </div>
      </aside>
      <header className="mobile-header">
        <a href="#dashboard">
          <img src="/scrap-logo.webp" alt="The Scrap Exchange" />
          <strong>Scale Tracker</strong>
        </a>
        <button
          className="icon-button"
          aria-label="Sign out"
          onClick={async () => {
            const { error } = await db.auth.signOut();
            if (error) setAuthError(error.message);
          }}
        >
          <LogOut size={19} />
        </button>
      </header>
      <main ref={main} id="main-content" className="main-pane" tabIndex={-1}>
        <div className="page-header">
          <div>
            <h1>{currentNavigation.label}</h1>
            <p>{fullDate.format(new Date())}</p>
          </div>
          <div className="account">
            <span>{session.user.email}</span>
            <button
              className="button-secondary"
              onClick={async () => {
                const { error } = await db.auth.signOut();
                if (error) setAuthError(error.message);
              }}
            >
              <LogOut size={16} />
              Sign out
            </button>
          </div>
        </div>
        {authError && (
          <p role="alert" className="error-notice">
            {authError}
          </p>
        )}
        {view !== "guide" && (
          <>
            <section className="global-filters" aria-label="Reporting filters">
              <div className="scope-pills" aria-label="Scale scope">
                <button
                  className={!scaleId ? "selected" : ""}
                  aria-pressed={!scaleId}
                  onClick={() => setScaleId("")}
                >
                  All scales
                </button>
                {scales.map((scale) => (
                  <button
                    key={scale.scale_id}
                    className={scaleId === scale.scale_id ? "selected" : ""}
                    aria-pressed={scaleId === scale.scale_id}
                    onClick={() => setScaleId(scale.scale_id)}
                  >
                    {scale.name}
                    {!scale.enabled && " (disabled)"}
                  </button>
                ))}
              </div>
              <div className="range-controls">
                <label className="preset-control">
                  <span>
                    <CalendarDays size={15} />
                    Period
                  </span>
                  <select
                    value={preset}
                    onChange={(event) => {
                      const next = presets.find(
                        (item) => item.value === event.target.value,
                      );
                      if (next) {
                        const range = periodFromPreset(next.value, today);
                        setFrom(range.from);
                        setTo(range.to);
                        setGroupBy(
                          next.value.endsWith("year") ? "month" : "day",
                        );
                      }
                      setPreset(event.target.value);
                    }}
                  >
                    {presets.map((item) => (
                      <option value={item.value} key={item.value}>
                        {item.label}
                      </option>
                    ))}
                    <option value="custom">Custom</option>
                  </select>
                </label>
                <label>
                  From
                  <input
                    type="date"
                    value={from}
                    max={to}
                    onChange={(event) => {
                      setFrom(event.target.value);
                      setPreset("custom");
                    }}
                  />
                </label>
                <label>
                  To
                  <input
                    type="date"
                    value={to}
                    min={from}
                    max={today}
                    onChange={(event) => {
                      setTo(event.target.value);
                      setPreset("custom");
                    }}
                  />
                </label>
              </div>
            </section>
            <div className="data-boundary">
              <span>
                <strong>Recorded weigh-ins only.</strong> Loads are not donors;
                receipt times are not capture times.
              </span>
              <a href="#guide">How to read this data</a>
            </div>
            {!validRange && (
              <p className="error-notice" role="alert">
                Choose a valid date range with the start on or before the end.
              </p>
            )}
            {loadError && (
              <div className="error-notice" role="alert">
                <span>
                  {loadError}.{" "}
                  {ready
                    ? "Showing the last successful snapshot; metrics may be outdated."
                    : "No report is available for this selection yet."}
                </span>
                <button
                  className="button-secondary"
                  onClick={() => setRevision((value) => value + 1)}
                >
                  Retry
                </button>
              </div>
            )}
            <div className="refresh-bar">
              <span>
                {refreshing
                  ? "Refreshing records…"
                  : ready && refreshedAt
                    ? `Refreshed ${receiptFormat.format(new Date(refreshedAt))} ET · checks every 5s`
                    : "Waiting for records"}
              </span>
              <div className="toolbar-actions">
                <button
                  className="button-secondary"
                  disabled={!validRange || refreshing}
                  onClick={() => setRevision((value) => value + 1)}
                >
                  <RefreshCw size={15} />
                  Refresh
                </button>
                <button
                  className="button-secondary"
                  disabled={!ready || !rows.length}
                  onClick={() => exportRows(rows)}
                >
                  <Download size={15} />
                  Export period CSV
                </button>
              </div>
            </div>
          </>
        )}
        <Suspense
          fallback={
            <div className="panel loading-panel" role="status">
              Loading view…
            </div>
          }
        >
          {view === "guide" ? (
            <DataGuide />
          ) : !ready ? (
            <div className="panel loading-panel" role="status">
              {validRange
                ? "Loading selected period and comparison…"
                : "Choose dates to view your report."}
            </div>
          ) : view === "history" ? (
            <HistoryView
              rows={rows}
              scales={scales}
              onVoid={voidWeighIn}
              onExport={exportRows}
            />
          ) : (
            <AnalyticsPanels
              analysis={analysis}
              previous={previous}
              period={period}
              previousPeriod={comparisonPeriod}
              groupBy={groupBy}
              onGroupBy={setGroupBy}
              view={view}
              onHistory={() => {
                window.location.hash = "history";
              }}
              onScale={selectScale}
              includesToday={to >= today}
            />
          )}
        </Suspense>
        <footer className="page-footer">
          Independent Scale Tracker · Pounds · America/New_York
          <br />
          Weight is not proof of reuse or diversion. No automatic writes to
          Thrift Tracker.
        </footer>
      </main>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navigation.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            aria-current={view === item.id ? "page" : undefined}
            className={view === item.id ? "active" : ""}
          >
            <item.icon size={20} />
            <span>{item.id === "history" ? "History" : item.label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
