import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { mountPage } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { PageHeader } from "../components/index.js";

/* ─── Constants ──────────────────────────────────────────────────────────────── */
const PAGE_SIZE = 25;

const FILTERS = [
  { id: "all",      get label() { return window.App.i18n.t("All"); } },
  { id: "unread",   get label() { return window.App.i18n.t("Unread"); } },
  { id: "replies",  get label() { return window.App.i18n.t("Replies"); } },
  { id: "hot",      get label() { return window.App.i18n.t("Hot"); } },
  { id: "imports",  get label() { return window.App.i18n.t("Imports"); } },
  { id: "problems", get label() { return window.App.i18n.t("Problems"); } },
];

/* ─── NotificationList ───────────────────────────────────────────────────────── */
// We render the list items via the existing App.notificationsUI.itemHtml /
// wireList helpers so the formatting, icons and click handlers stay in sync
// with the bell-dropdown panel — no logic duplication.
function NotificationList({ rows, now, loading, error, onRetry, filter }) {
  const { t } = useI18n();
  const listRef = useRef(null);

  useEffect(() => {
    if (!listRef.current || loading || error) return;
    const UI = window.App?.notificationsUI;
    if (!UI?.wireList) return;
    UI.wireList(listRef.current, rows, null);
  }, [rows, loading, error]);

  if (loading) {
    return (
      <ul class="notif-list notif-list-page" aria-live="polite">
        <li class="notif-empty">{t("Loading…")}</li>
      </ul>
    );
  }

  if (error) {
    return (
      <ul class="notif-list notif-list-page" aria-live="polite">
        <li class="notif-empty">
          {t("Notifications couldn't be loaded.")}{" "}
          <button type="button" class="btn btn-sm" onClick={onRetry}>
            {t("Try again")}
          </button>
        </li>
      </ul>
    );
  }

  if (!rows.length) {
    return (
      <ul class="notif-list notif-list-page" aria-live="polite">
        <li class="notif-empty">
          {filter === "all" ? t("No notifications yet.") : t("Nothing here for this filter.")}
        </li>
      </ul>
    );
  }

  const UI = window.App?.notificationsUI;
  const html = UI?.itemHtml
    ? rows.map((n) => UI.itemHtml(n, now)).join("")
    : "";

  return (
    <ul
      class="notif-list notif-list-page"
      aria-live="polite"
      ref={listRef}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/* ─── Pager ──────────────────────────────────────────────────────────────────── */
function Pager({ offset, total, rowCount, onPrev, onNext }) {
  const { t } = useI18n();
  if (total <= PAGE_SIZE) return null;
  const from = total ? offset + 1 : 0;
  const to   = Math.min(offset + rowCount, total);
  return (
    <div class="notif-pager">
      <span class="form-help">{from}–{to} of {total}</span>
      <button
        type="button"
        class="btn btn-sm"
        data-role="notif-prev"
        disabled={offset <= 0}
        onClick={onPrev}
      >
        {t("Previous")}
      </button>
      <button
        type="button"
        class="btn btn-sm"
        data-role="notif-next"
        disabled={to >= total}
        onClick={onNext}
      >
        {t("Next")}
      </button>
    </div>
  );
}

/* ─── NotificationsPage ─────────────────────────────────────────────────────── */
function NotificationsPage() {
  const { t } = useI18n();
  const [filter, setFilter]   = useState("all");
  const [offset, setOffset]   = useState(0);
  const [rows,   setRows]     = useState([]);
  const [total,  setTotal]    = useState(0);
  const [now,    setNow]      = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(false);

  const load = useCallback(async (currentFilter, currentOffset) => {
    setLoading(true);
    setError(false);
    try {
      const result = await window.App.store.notifications.list({
        filter: currentFilter,
        limit:  PAGE_SIZE,
        offset: currentOffset,
      });
      setRows(result.rows || []);
      setTotal(result.total || 0);
      setNow(new Date());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    window.App?.app?.setBreadcrumbs([{ get label() { return window.App.i18n.t("Notifications"); } }]);
    load("all", 0);
  }, [load]);

  function handleFilter(id) {
    setFilter(id);
    setOffset(0);
    load(id, 0);
  }

  async function markAllRead() {
    try {
      await window.App.store.notifications.markAllRead();
    } catch {
      window.App?.app?.toast(t("Couldn't mark notifications as read. Please try again."), "danger");
      return;
    }
    window.App?.notificationsUI?.refresh?.();
    load(filter, offset);
  }

  function prevPage() {
    const next = Math.max(0, offset - PAGE_SIZE);
    setOffset(next);
    load(filter, next);
  }
  function nextPage() {
    const next = offset + PAGE_SIZE;
    setOffset(next);
    load(filter, next);
  }

  return (
    <div>
      <PageHeader
        title={t("Notifications")}
        description={t("Replies, unsubscribes, imports and follow-up problems, newest first.")}
        actions={
          <button type="button" class="btn" data-role="notif-page-mark-all" onClick={markAllRead}>
            {t("Mark all as read")}
          </button>
        }
      />

      {/* Filter tabs */}
      <div class="notif-filters" role="group" aria-label={t("Show")}>
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            class="btn btn-sm notif-filter"
            data-filter={f.id}
            aria-pressed={String(f.id === filter)}
            onClick={() => handleFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      <section class="card">
        <NotificationList
          rows={rows}
          now={now}
          loading={loading}
          error={error}
          filter={filter}
          onRetry={() => load(filter, offset)}
        />
        <Pager
          offset={offset}
          total={total}
          rowCount={rows.length}
          onPrev={prevPage}
          onNext={nextPage}
        />
      </section>
    </div>
  );
}

/* ─── Mount ─────────────────────────────────────────────────────────────────── */
function render(container) {
  mountPage(container, <NotificationsPage />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.notifications = { render };
