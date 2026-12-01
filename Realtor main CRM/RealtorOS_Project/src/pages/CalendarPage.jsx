import { useState } from "preact/hooks";
import { mountPage } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, Icon, LoadingState, PageHeader } from "../components/index.js";

const DEPS = ["showings", "contacts", "properties", "tasks", "deals", "milestones"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

let savedViewMode = "month";
let savedDate = new Date();

function formatMonthLabel(d) {
  return d.toLocaleString("en-US", { month: "long", year: "numeric" });
}

function eventTypeIcon(type) {
  switch (type) {
    case "showing": return "🏠";
    case "task": return "✓";
    case "closing": return "💰";
    case "milestone": return "🎯";
    default: return "📅";
  }
}

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

function collectEvents(state, from, to) {
  const events = [];
  (state.showings || []).forEach((sh) => {
    if (!sh.date || sh.date < from || sh.date > to) return;
    const c = sh.contactId ? state.contacts.find((x) => x.id === sh.contactId) : null;
    const p = sh.propertyId ? state.properties.find((x) => x.id === sh.propertyId) : null;
    events.push({
      date: sh.date,
      time: sh.startTime || "",
      type: "showing",
      label: (p ? p.address : "Showing") + (c ? ` — ${c.name}` : ""),
      color: "var(--event-showing)",
      link: p ? `/properties/${p.id}` : (c ? `/contacts/${c.id}` : null),
    });
  });

  (state.tasks || []).forEach((t) => {
    if (!t.dueDate || t.dueDate < from || t.dueDate > to || t.status === "Completed") return;
    events.push({
      date: t.dueDate,
      time: "",
      type: "task",
      label: t.title,
      color: t.priority === "High"
        ? "var(--event-task-high)"
        : (t.priority === "Low" ? "var(--event-task-low)" : "var(--event-task-medium)"),
      link: null,
      taskId: t.id,
    });
  });

  (state.deals || []).forEach((d) => {
    if (!d.closeDate || d.closeDate < from || d.closeDate > to) return;
    const st = (state.settings.pipelineStages || []).find((s) => s.name === d.stage);
    if (st && st.terminal) return;
    events.push({
      date: d.closeDate,
      time: "",
      type: "closing",
      label: `Closing: ${d.name}`,
      color: "var(--event-closing)",
      link: `/pipeline/${d.id}`,
    });
  });

  (state.milestones || []).forEach((m) => {
    if (!m.dueDate || m.status === "Complete" || m.dueDate < from || m.dueDate > to) return;
    const deal = m.dealId ? state.deals.find((x) => x.id === m.dealId) : null;
    if (deal && deal.closeDate === m.dueDate && /clos/i.test(m.name || "")) {
      const dst = (state.settings.pipelineStages || []).find((s) => s.name === deal.stage);
      if (!dst || !dst.terminal) return;
    }
    events.push({
      date: m.dueDate,
      time: "",
      type: "milestone",
      label: m.name + (deal ? ` — ${deal.name}` : ""),
      color: "var(--event-milestone)",
      link: deal ? `/pipeline/${deal.id}` : null,
    });
  });

  events.sort((a, b) => {
    const dc = a.date.localeCompare(b.date);
    if (dc !== 0) return dc;
    return (a.time || "99:99").localeCompare(b.time || "99:99");
  });

  return events;
}

function MonthGrid({ currentDate, events, todayISO }) {
  const { t } = useI18n();
  const util = window.App.util;
  const y = currentDate.getFullYear();
  const m = currentDate.getMonth();
  const startDay = new Date(y, m, 1).getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();

  const byDate = {};
  events.forEach((e) => { (byDate[e.date] = byDate[e.date] || []).push(e); });
  const totalSlots = Math.ceil((startDay + daysInMonth) / 7) * 7;
  const ym = `${y}-${String(m + 1).padStart(2, "0")}`;

  const cells = [];
  for (let i = 0; i < totalSlots; i++) {
    const day = i - startDay + 1;
    const valid = day >= 1 && day <= daysInMonth;
    const dateISO = valid ? `${ym}-${String(day).padStart(2, "0")}` : "";
    const isToday = dateISO === todayISO;
    const dayEvents = valid ? (byDate[dateISO] || []) : [];

    cells.push(
      <div
        key={`slot-${i}`}
        class={`cal-cell ${valid ? "" : "cal-cell-empty"} ${isToday ? "cal-cell-today" : ""}`}
      >
        {valid ? <div class="cal-day">{day}</div> : null}
        {dayEvents.slice(0, 3).map((e, idx) => (
          <div
            key={`${e.type}-${idx}`}
            class="cal-event"
            style={{ borderLeftColor: e.color }}
            role={e.link ? "button" : undefined}
            tabIndex={e.link ? 0 : undefined}
            title={e.label}
            onClick={e.link ? () => window.App.app.navigate(e.link) : undefined}
            onKeyDown={e.link ? (ev) => {
              if (ev.key === "Enter" || ev.key === " ") {
                ev.preventDefault();
                window.App.app.navigate(e.link);
              }
            } : undefined}
          >
            {e.time ? <span class="cal-event-time">{e.time}</span> : null}
            <span class="cal-event-label">{util.truncate(e.label, 22)}</span>
          </div>
        ))}
        {dayEvents.length > 3 ? (
          <div class="cal-more">{t("+{0} more", dayEvents.length - 3)}</div>
        ) : null}
      </div>,
    );
  }

  return (
    <div class="cal-grid">
      {WEEKDAYS.map((day) => <div key={day} class="cal-header">{t(day)}</div>)}
      {cells}
    </div>
  );
}

function AgendaList({ events, todayISO }) {
  const { t } = useI18n();
  const util = window.App.util;

  if (events.length === 0) {
    return (
      <div class="empty" style={{ padding: "var(--empty-padding)" }}>
        <h3>{t("Nothing this month")}</h3>
        <p>{t("No showings, tasks, closings, or milestones scheduled.")}</p>
      </div>
    );
  }

  const groups = {};
  events.forEach((e) => { (groups[e.date] = groups[e.date] || []).push(e); });
  const dates = Object.keys(groups).sort();

  return (
    <div>
      {dates.map((d) => {
        const isToday = d === todayISO;
        const label = isToday ? t("Today — {0}", util.formatDate(d, "long")) : util.formatDate(d, "long");
        return (
          <div key={d} class={`agenda-day${isToday ? " agenda-today" : ""}`}>
            <div class="agenda-date">{label}</div>
            {groups[d].map((e, idx) => (
              <div
                key={`${d}-${idx}`}
                class={`item-row${e.link ? " clickable" : ""}`}
                onClick={e.link ? () => window.App.app.navigate(e.link) : undefined}
              >
                <div
                  class="icon-slot"
                  style={{
                    background: `color-mix(in srgb, ${e.color} 14%, transparent)`,
                    color: e.color,
                    fontSize: "var(--font-size-xs)",
                    fontWeight: 700,
                  }}
                >
                  {eventTypeIcon(e.type)}
                </div>
                <div class="body">
                  <div class="title">{e.label}</div>
                  <div class="sub">
                    {t(capitalize(e.type))}
                    {e.time ? ` · ${e.time}` : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function CalendarView() {
  const { t } = useI18n();
  const [viewMode, setViewMode] = useState(savedViewMode);
  const [currentDate, setCurrentDate] = useState(() => new Date(savedDate.getTime()));

  const state = window.App.store.getState();
  const todayISO = window.App.util.todayISO();
  const y = currentDate.getFullYear();
  const m = currentDate.getMonth();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const ym = `${y}-${String(m + 1).padStart(2, "0")}`;
  const events = collectEvents(state, `${ym}-01`, `${ym}-${String(daysInMonth).padStart(2, "0")}`);

  function shiftMonth(delta) {
    const next = new Date(currentDate.getFullYear(), currentDate.getMonth() + delta, 1);
    savedDate = next;
    setCurrentDate(next);
  }

  function goToday() {
    const next = new Date();
    savedDate = next;
    setCurrentDate(next);
  }

  return (
    <div>
      <PageHeader
        title={t("Calendar")}
        description={t("Showings, task deadlines, deal closings, and milestones — all in one view.")}
        actions={(
          <>
            <button type="button" class="btn btn-sm" id="calAddTask" onClick={() => window.App.pages.contacts.openTaskModal({})}>
              <Icon name="plus" /> {t("Task")}
            </button>
            <button type="button" class="btn btn-sm" id="calAddAct" onClick={() => window.App.pages.contacts.openActivityModal({})}>
              <Icon name="plus" /> {t("Activity")}
            </button>
            <button type="button" class="btn btn-sm btn-primary" id="calAddShow" onClick={() => window.App.pages.contacts.openShowingModal({})}>
              <Icon name="plus" /> {t("Showing")}
            </button>
          </>
        )}
      />

      <div class="filter-bar">
        <button type="button" class="btn btn-sm" id="calPrev" onClick={() => shiftMonth(-1)}>
          ← {t("Prev")}
        </button>
        <strong id="calLabel" style={{ minWidth: "140px", textAlign: "center", fontSize: "var(--font-size-md)" }}>
          {formatMonthLabel(currentDate)}
        </strong>
        <button type="button" class="btn btn-sm" id="calNext" onClick={() => shiftMonth(1)}>
          {t("Next")} →
        </button>
        <button type="button" class="btn btn-sm" id="calToday" onClick={goToday}>
          {t("Today")}
        </button>
        <div style={{ flex: 1 }} />
        <button
          type="button"
          class={`btn btn-sm ${viewMode === "month" ? "btn-primary" : ""}`}
          id="calMonth"
          onClick={() => { savedViewMode = "month"; setViewMode("month"); }}
        >
          {t("Month")}
        </button>
        <button
          type="button"
          class={`btn btn-sm ${viewMode === "agenda" ? "btn-primary" : ""}`}
          id="calAgenda"
          onClick={() => { savedViewMode = "agenda"; setViewMode("agenda"); }}
        >
          {t("Agenda")}
        </button>
      </div>

      <Card zeroPadding>
        <div id="calBody" style={{ minHeight: "400px" }}>
          {viewMode === "month" ? (
            <MonthGrid currentDate={currentDate} events={events} todayISO={todayISO} />
          ) : (
            <AgendaList events={events} todayISO={todayISO} />
          )}
        </div>
      </Card>
    </div>
  );
}

let renderSeq = 0;

export async function render(container) {
  const seq = ++renderSeq;
  const wasConnected = Boolean(container && container.isConnected);
  window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Calendar"); } }]);
  window.App.app.setTopActions("");
  mountPage(container, <LoadingState />);
  await window.App.store.ensureLoaded(DEPS);
  if (seq !== renderSeq || (wasConnected && !container.isConnected)) return;
  mountPage(container, <CalendarView />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.calendar = { render };
