import { useMemo, useRef, useState } from "preact/hooks";
import { mountPage, openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, CustomFieldsSection, EmptyState, FilterBar, FormField, Icon, LoadingState, PageHeader } from "../components/index.js";

const DEPS = ["tasks", "contacts", "deals", "teamMembers"];
const TASK_STATUSES = ["To Do", "In Progress", "Completed"];
const PRI_ORDER = { High: 0, Medium: 1, Low: 2 };

let savedFilters = { search: "", status: "", priority: "", contactId: "", dealId: "", sort: "due-asc" };

function TaskModalBody({ id, initial, taskPriorities, contacts, deals, teamMembers, handle }) {
  const { t } = useI18n();
  const formRef = useRef(null);
  const editing = Boolean(id);

  const [title, setTitle] = useState(initial.title || "");
  const [dueDate, setDueDate] = useState(initial.dueDate || "");
  const [priority, setPriority] = useState(initial.priority || "Medium");
  const [status, setStatus] = useState(initial.status || "To Do");
  const [contactId, setContactId] = useState(initial.contactId || "");
  const [dealId, setDealId] = useState(initial.dealId || "");
  const [assignedToId, setAssignedToId] = useState(initial.assignedToId || "");
  const [notes, setNotes] = useState(initial.notes || "");
  const [titleErr, setTitleErr] = useState(false);
  const [saving, setSaving] = useState(false);

  async function onSave() {
    const trimmed = title.trim();
    if (!trimmed) {
      setTitleErr(true);
      return;
    }
    setTitleErr(false);
    const scope = formRef.current || document;
    const cfUi = window.App.customFieldsUI;
    if (cfUi) {
      const missing = cfUi.findMissingRequired(scope, "task");
      if (missing.length) {
        window.App.app.toast(
          `${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} required.`,
          "danger",
        );
        return;
      }
    }

    const customValues = cfUi ? cfUi.collectValues(scope, "task") : {};
    const patch = {
      title: trimmed,
      dueDate: dueDate || null,
      priority,
      status,
      contactId: contactId || null,
      dealId: dealId || null,
      propertyId: initial.propertyId || null,
      assignedToId: assignedToId || null,
      notes,
    };

    setSaving(true);
    let savedId = id;
    try {
      if (editing) {
        await window.App.store.tasks.update(id, patch);
        window.App.app.toast(t("Task updated."), "success");
      } else {
        const created = await window.App.store.tasks.create(patch);
        savedId = created && created.id;
        window.App.app.toast(t("Task added."), "success");
      }
      if (savedId && window.App.store.customFields) {
        await window.App.store.customFields.setValues("task", savedId, customValues);
      }
      handle.close();
      window.App.app.route();
    } catch (err) {
      window.App.app.toast(t("Could not save task: ") + err.message, "danger");
      setSaving(false);
    }
  }

  function onDelete() {
    window.App.app.confirmDialog({
      get title() { return window.App.i18n.t("Delete Task?"); },
      get message() { return window.App.i18n.t("This will permanently delete this task."); },
      okLabel: "Delete",
      danger: true,
    }, async () => {
      try {
        await window.App.store.tasks.delete(id);
        window.App.app.toast(window.App.i18n.t("Task deleted."), "success");
        handle.close();
        window.App.app.route();
      } catch (err) {
        window.App.app.toast(window.App.i18n.t("Could not delete task: ") + err.message, "danger");
      }
    });
  }

  return (
    <>
      <div class="modal-body">
        <form id="taskForm" ref={formRef} novalidate>
          <div class="form-grid">
            <FormField
              label={t("Title")}
              htmlFor="tfTitle"
              required
              full
              error={titleErr ? t("Title is required.") : ""}
            >
              <input
                type="text"
                id="tfTitle"
                value={title}
                onInput={(e) => { setTitle(e.target.value); setTitleErr(false); }}
                required
              />
            </FormField>
            <FormField label={t("Due Date")} htmlFor="tfDue">
              <input type="date" id="tfDue" value={dueDate} onInput={(e) => setDueDate(e.target.value)} />
            </FormField>
            <FormField label={t("Priority")} htmlFor="tfPri">
              <select id="tfPri" value={priority} onChange={(e) => setPriority(e.target.value)}>
                {taskPriorities.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </FormField>
            <FormField label={t("Status")} htmlFor="tfStatus">
              <select id="tfStatus" value={status} onChange={(e) => setStatus(e.target.value)}>
                {TASK_STATUSES.map((st) => <option key={st} value={st}>{t(st)}</option>)}
              </select>
            </FormField>
            <FormField label={t("Contact")} htmlFor="tfContact">
              <select id="tfContact" value={contactId} onChange={(e) => setContactId(e.target.value)}>
                <option value="">{t("— none —")}</option>
                {contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </FormField>
            <FormField label={t("Deal")} htmlFor="tfDeal" full>
              <select id="tfDeal" value={dealId} onChange={(e) => setDealId(e.target.value)}>
                <option value="">{t("— none —")}</option>
                {deals.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </FormField>
            <FormField label={t("Assigned To")} htmlFor="tfAssignedTo">
              <select id="tfAssignedTo" value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)}>
                <option value="">{t("— unassigned —")}</option>
                {teamMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}{m.active === false ? t(" (inactive)") : ""}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label={t("Notes")} htmlFor="tfNotes" full>
              <textarea id="tfNotes" rows="3" value={notes} onInput={(e) => setNotes(e.target.value)} />
            </FormField>
          </div>
          <CustomFieldsSection entity="task" recordId={editing ? id : null} />
        </form>
      </div>
      <div class="modal-footer">
        {editing ? (
          <button type="button" class="btn btn-danger" data-role="delete" onClick={onDelete}>
            {t("Delete")}
          </button>
        ) : null}
        <button type="button" class="btn" data-role="cancel" onClick={() => handle.close()}>
          {t("Cancel")}
        </button>
        <button type="button" class="btn btn-primary" data-role="save" disabled={saving} onClick={onSave}>
          {editing ? t("Save") : t("Add Task")}
        </button>
      </div>
    </>
  );
}

export async function openTaskModal(id, prefill) {
  const editing = Boolean(id);
  try {
    await window.App.store.ensureLoaded(DEPS);
  } catch (err) {
    console.error("[openTaskModal] Pre-load failed:", err);
    window.App.app.toast(window.App.i18n.t("Could not open this action. Please try again."), "danger");
    return;
  }
  const state = window.App.store.getState();
  const existing = editing ? state.tasks.find((x) => x.id === id) : null;
  if (editing && !existing) {
    window.App.app.toast(window.App.i18n.t("Task not found."), "danger");
    return;
  }

  const defaults = {
    title: "",
    dueDate: null,
    priority: "Medium",
    status: "To Do",
    contactId: null,
    dealId: null,
    propertyId: null,
    assignedToId: null,
    notes: "",
  };
  const initial = existing || Object.assign({}, defaults, prefill || {});
  const contacts = (state.contacts || []).slice().sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  const deals = (state.deals || []).slice().sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  const teamMembers = (state.teamMembers || [])
    .filter((m) => m.active !== false || m.id === initial.assignedToId)
    .sort((a, b) => (a.name || "").localeCompare(b.name || ""));

  openPreactModal({
    title: editing ? "Edit Task" : "Add Task",
    renderContent: (handle) => (
      <TaskModalBody
        id={id}
        initial={initial}
        taskPriorities={(state.settings && state.settings.taskPriorities) || ["High", "Medium", "Low"]}
        contacts={contacts}
        deals={deals}
        teamMembers={teamMembers}
        handle={handle}
      />
    ),
  });
}

export function TasksView() {
  const { t } = useI18n();
  const [search, setSearch] = useState(savedFilters.search);
  const [statusFilter, setStatusFilter] = useState(savedFilters.status);
  const [priorityFilter, setPriorityFilter] = useState(savedFilters.priority);
  const [contactFilter, setContactFilter] = useState(savedFilters.contactId);
  const [sort, setSort] = useState(savedFilters.sort);
  const [busyId, setBusyId] = useState(null);

  const state = window.App.store.getState();
  const util = window.App.util;
  const today = util.todayISO();
  const in7 = util.addDaysISO(today, 7);
  const all = state.tasks;

  const contacts = useMemo(
    () => state.contacts.slice().sort((a, b) => a.name.localeCompare(b.name)),
    [state.contacts],
  );
  const contactById = useMemo(() => new Map(state.contacts.map((c) => [c.id, c])), [state.contacts]);
  const dealById = useMemo(() => new Map(state.deals.map((d) => [d.id, d])), [state.deals]);

  const overdueCount = all.filter((x) => x.dueDate && x.dueDate < today && x.status !== "Completed").length;
  const todayCount = all.filter((x) => x.dueDate === today && x.status !== "Completed").length;

  const filtered = useMemo(() => {
    let out = all.slice();
    if (search) {
      const q = search.toLowerCase();
      out = out.filter((x) => (x.title || "").toLowerCase().includes(q) || (x.notes || "").toLowerCase().includes(q));
    }
    if (priorityFilter) out = out.filter((x) => x.priority === priorityFilter);
    if (contactFilter) out = out.filter((x) => x.contactId === contactFilter);
    if (savedFilters.dealId) out = out.filter((x) => x.dealId === savedFilters.dealId);

    switch (statusFilter) {
      case "open":
        out = out.filter((x) => x.status !== "Completed");
        break;
      case "overdue":
        out = out.filter((x) => x.dueDate && x.dueDate < today && x.status !== "Completed");
        break;
      case "today":
        out = out.filter((x) => x.dueDate === today && x.status !== "Completed");
        break;
      case "upcoming":
        out = out.filter((x) => x.dueDate && x.dueDate >= today && x.dueDate <= in7 && x.status !== "Completed");
        break;
      case "Completed":
        out = out.filter((x) => x.status === "Completed");
        break;
      default:
        break;
    }

    switch (sort) {
      case "due-desc":
        out.sort((a, b) => (b.dueDate || "").localeCompare(a.dueDate || ""));
        break;
      case "pri-asc":
        out.sort((a, b) => (PRI_ORDER[a.priority] ?? 1) - (PRI_ORDER[b.priority] ?? 1));
        break;
      case "created-desc":
        out.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
        break;
      default:
        out.sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
    }
    return out;
  }, [all, search, priorityFilter, contactFilter, statusFilter, sort, today, in7]);

  async function toggleComplete(e, task) {
    e.stopPropagation();
    setBusyId(task.id);
    try {
      if (task.status === "Completed") await window.App.store.tasks.update(task.id, { status: "To Do" });
      else await window.App.store.tasks.complete(task.id);
      window.App.app.route();
    } catch (err) {
      window.App.app.toast(t("Could not update task: ") + err.message, "danger");
      setBusyId(null);
    }
  }

  const stats = [
    { label: t("Open Tasks"), value: all.filter((x) => x.status !== "Completed").length },
    { label: t("Overdue"), value: overdueCount, valueStyle: overdueCount ? { color: "var(--danger)" } : undefined },
    { label: t("Due Today"), value: todayCount },
    { label: t("Completed"), value: all.filter((x) => x.status === "Completed").length },
  ];

  const countLabel = t("{0} of {1} task{2}", filtered.length, all.length, all.length === 1 ? "" : "s");

  return (
    <div>
      <PageHeader
        title={t("Tasks")}
        description={t("Everything on your plate — overdue, today, upcoming, and completed. Filter, search, and knock them out.")}
        actions={(
          <button type="button" class="btn btn-primary" id="addTaskBtn" onClick={() => openTaskModal(null)}>
            <Icon name="plus" /> {t("Add Task")}
          </button>
        )}
      />

      {/* One-line KPI strip instead of four big cards. */}
      <div data-kpi-strip style={{
            display: "flex", flexWrap: "wrap", gap: "6px 22px", alignItems: "baseline",
            background: "var(--card)", border: "1px solid var(--border)",
            borderRadius: "var(--radius-lg)", padding: "10px 16px", marginBottom: "16px",
            fontSize: "var(--font-size-sm)", color: "var(--text-muted)",
          }}>
        {stats.map((s) => (
          <span key={s.label} data-kpi>
            <strong style={{ color: "var(--text-strong)", fontSize: "var(--font-size-md)", ...(s.valueStyle || {}) }}>{s.value}</strong>
            {" "}{s.label}
          </span>
        ))}
      </div>

      <FilterBar
        searchId="tSearch"
        searchValue={search}
        searchPlaceholder={t("Search tasks…")}
        onSearch={(v) => { savedFilters.search = v; setSearch(v); }}
      >
        <select
          id="tStatus"
          aria-label={t("Status")}
          value={statusFilter}
          onChange={(e) => { savedFilters.status = e.target.value; setStatusFilter(e.target.value); }}
        >
          <option value="">{t("All statuses")}</option>
          <option value="open">{t("Open")}</option>
          <option value="overdue">{t("Overdue")}</option>
          <option value="today">{t("Due Today")}</option>
          <option value="upcoming">{t("Upcoming (7 days)")}</option>
          <option value="Completed">{t("Completed")}</option>
        </select>
        <select
          id="tPriority"
          aria-label={t("Priority")}
          value={priorityFilter}
          onChange={(e) => { savedFilters.priority = e.target.value; setPriorityFilter(e.target.value); }}
        >
          <option value="">{t("All priorities")}</option>
          {["High", "Medium", "Low"].map((p) => <option key={p} value={p}>{t(p)}</option>)}
        </select>
        <select
          id="tContact"
          aria-label={t("Contact")}
          value={contactFilter}
          onChange={(e) => { savedFilters.contactId = e.target.value; setContactFilter(e.target.value); }}
        >
          <option value="">{t("All contacts")}</option>
          {contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select
          id="tSort"
          aria-label={t("Sort")}
          value={sort}
          onChange={(e) => { savedFilters.sort = e.target.value; setSort(e.target.value); }}
        >
          <option value="due-asc">{t("Due date (soonest)")}</option>
          <option value="due-desc">{t("Due date (latest)")}</option>
          <option value="pri-asc">{t("Priority (highest first)")}</option>
          <option value="created-desc">{t("Created (newest)")}</option>
        </select>
      </FilterBar>

      <Card title={countLabel} zeroPadding>
        {filtered.length === 0 ? (
          all.length === 0 ? (
            <EmptyState
              icon={<Icon name="check" />}
              title={t("No tasks yet")}
              description={t("Add your first task and it will show here with its due date.")}
              exampleLabel={t("Example")}
              example={(
                <>
                  <strong>{t("Call Sarah Khan back")}</strong>
                  <span>{t("Due today · High priority")}</span>
                </>
              )}
              action={(
                <button type="button" class="btn btn-primary" onClick={() => openTaskModal(null)}>
                  {t("+ Add your first task")}
                </button>
              )}
            />
          ) : (
            <div class="empty">
              <h3>{t("No matches")}</h3>
              <p>{t("Adjust your filters.")}</p>
            </div>
          )
        ) : (
          filtered.map((task) => {
            const overdue = Boolean(task.dueDate && task.dueDate < today && task.status !== "Completed");
            const isDone = task.status === "Completed";
            const c = task.contactId ? contactById.get(task.contactId) : null;
            const d = task.dealId ? dealById.get(task.dealId) : null;
            const priCls = task.priority === "High" ? "badge-danger" : task.priority === "Low" ? "badge-neutral" : "badge-warning";
            return (
              <div key={task.id} class="item-row" data-task-id={task.id}>
                <button
                  type="button"
                  class={`task-check ${isDone ? "checked" : ""}`}
                  data-toggle={task.id}
                  disabled={busyId === task.id}
                  title={t(isDone ? "Reopen" : "Complete")}
                  aria-label={`${t(isDone ? "Reopen" : "Complete")} ${t("task")}`}
                  onClick={(e) => toggleComplete(e, task)}
                >
                  {isDone ? "✓" : ""}
                </button>
                <div class="body clickable" data-edit={task.id} onClick={() => openTaskModal(task.id)}>
                  <div
                    class="title"
                    style={isDone ? { textDecoration: "line-through", color: "var(--text-muted)" } : undefined}
                  >
                    {task.title}
                  </div>
                  <div class="sub">
                    <span class={`badge ${priCls}`}>{t(task.priority)}</span> · {task.status}
                    {task.dueDate ? ` · ${t("Due {0}", util.formatDate(task.dueDate))}` : ""}
                    {overdue ? <> <span class="badge badge-overdue">{t("Overdue")}</span></> : null}
                    {c ? (
                      <>
                        {" · "}
                        <a class="link" href={`#/contacts/${c.id}`} onClick={(e) => e.stopPropagation()}>
                          {c.name}
                        </a>
                      </>
                    ) : null}
                    {d ? (
                      <>
                        {" · "}
                        <a class="link" href={`#/pipeline/${d.id}`} onClick={(e) => e.stopPropagation()}>
                          {d.name}
                        </a>
                      </>
                    ) : null}
                  </div>
                </div>
                <div class="meta-right">{task.dueDate ? util.relativeDayLabel(task.dueDate) : "—"}</div>
                <button
                  type="button"
                  class="btn btn-sm"
                  data-edit-btn={task.id}
                  aria-label={`${t("Edit")} ${task.title}`}
                  onClick={() => openTaskModal(task.id)}
                >
                  {t("Edit")}
                </button>
              </div>
            );
          })
        )}
      </Card>
    </div>
  );
}

let renderSeq = 0;

export async function render(container) {
  const seq = ++renderSeq;
  const wasConnected = Boolean(container && container.isConnected);
  window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Tasks"); } }]);
  window.App.app.setTopActions("");
  mountPage(container, <LoadingState />);
  await window.App.store.ensureLoaded(DEPS);
  if (seq !== renderSeq || (wasConnected && !container.isConnected)) return;
  mountPage(container, <TasksView />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.tasks = { render, openTaskModal };
