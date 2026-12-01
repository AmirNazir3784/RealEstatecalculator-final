import { useMemo, useState } from "preact/hooks";
import { mountPage, openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, FilterBar, FormField, Icon, LoadingState, PageHeader, StatRow } from "../components/index.js";

const DEPS = ["referrals", "contacts", "deals"];
const STATUSES = ["New", "Contacted", "Working", "Closed Won", "Closed Lost"];
const STATUS_BADGE = {
  "New": "badge-info",
  "Contacted": "badge-neutral",
  "Working": "badge-warning",
  "Closed Won": "badge-success",
  "Closed Lost": "badge-danger",
};

let savedFilters = { search: "", status: "", sort: "date-desc" };

function ReferralModalBody({ id, initial, contacts, deals, handle }) {
  const { t } = useI18n();
  const util = window.App.util;
  const editing = Boolean(id);
  const [referrerId, setReferrerId] = useState(initial.referrerId || "");
  const [referredContactId, setReferredContactId] = useState(initial.referredContactId || "");
  const [date, setDate] = useState(initial.date || util.todayISO());
  const [status, setStatus] = useState(initial.status || "New");
  const [dealId, setDealId] = useState(initial.dealId || "");
  const [thankYouSent, setThankYouSent] = useState(initial.thankYouSent ? "true" : "false");
  const [thankYouExpense, setThankYouExpense] = useState(String(initial.thankYouExpense || 0));
  const [notes, setNotes] = useState(initial.notes || "");
  const [errors, setErrors] = useState({ from: false, to: false });
  const [saving, setSaving] = useState(false);

  async function onSave() {
    const nextErr = { from: !referrerId, to: !referredContactId };
    setErrors(nextErr);
    if (nextErr.from || nextErr.to) return;

    setSaving(true);
    const patch = {
      referrerId,
      referredContactId,
      date: date || util.todayISO(),
      status,
      dealId: dealId || null,
      thankYouSent: thankYouSent === "true",
      thankYouExpense: util.num(thankYouExpense),
      notes,
    };
    try {
      if (editing) {
        await window.App.store.referrals.update(id, patch);
        window.App.app.toast(t("Referral updated."), "success");
      } else {
        await window.App.store.referrals.create(patch);
        window.App.app.toast(t("Referral added."), "success");
      }
      handle.close();
      window.App.app.route();
    } catch (err) {
      window.App.app.toast(t("Could not save referral: ") + err.message, "danger");
      setSaving(false);
    }
  }

  function onDelete() {
    window.App.app.confirmDialog({
      get title() { return window.App.i18n.t("Delete Referral?"); },
      get message() { return window.App.i18n.t("This will permanently delete this referral."); },
      okLabel: "Delete",
      danger: true,
    }, async () => {
      try {
        await window.App.store.referrals.delete(id);
        window.App.app.toast(window.App.i18n.t("Referral deleted."), "success");
        handle.close();
        window.App.app.route();
      } catch (err) {
        window.App.app.toast(window.App.i18n.t("Could not delete referral: ") + err.message, "danger");
      }
    });
  }

  return (
    <>
      <div class="modal-body">
        <form id="refForm" novalidate>
          <div class="form-grid">
            <FormField
              label={t("Referrer")}
              htmlFor="rfFrom"
              required
              error={errors.from ? t("Referrer is required.") : ""}
            >
              <select
                id="rfFrom"
                value={referrerId}
                onChange={(e) => { setReferrerId(e.target.value); setErrors((prev) => ({ ...prev, from: false })); }}
                required
              >
                <option value="">{t("— select —")}</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>{`${c.name} (${c.role})`}</option>
                ))}
              </select>
            </FormField>
            <FormField
              label={t("Referred Contact")}
              htmlFor="rfTo"
              required
              error={errors.to ? t("Referred contact is required.") : ""}
            >
              <select
                id="rfTo"
                value={referredContactId}
                onChange={(e) => { setReferredContactId(e.target.value); setErrors((prev) => ({ ...prev, to: false })); }}
                required
              >
                <option value="">{t("— select —")}</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>{`${c.name} (${c.role})`}</option>
                ))}
              </select>
            </FormField>
            <FormField label={t("Date")} htmlFor="rfDate">
              <input type="date" id="rfDate" value={date} onInput={(e) => setDate(e.target.value)} />
            </FormField>
            <FormField label={t("Status")} htmlFor="rfStatus">
              <select id="rfStatus" value={status} onChange={(e) => setStatus(e.target.value)}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>{t(s)}</option>
                ))}
              </select>
            </FormField>
            <FormField label={t("Related Deal")} htmlFor="rfDeal">
              <select id="rfDeal" value={dealId} onChange={(e) => setDealId(e.target.value)}>
                <option value="">{t("— none —")}</option>
                {deals.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </FormField>
            <FormField label={t("Thank-you sent?")} htmlFor="rfThankYou">
              <select id="rfThankYou" value={thankYouSent} onChange={(e) => setThankYouSent(e.target.value)}>
                <option value="false">{t("No")}</option>
                <option value="true">{t("Yes")}</option>
              </select>
            </FormField>
            <FormField label={t("Thank-you Expense ($)")} htmlFor="rfExpense">
              <input
                type="number"
                id="rfExpense"
                min="0"
                step="1"
                value={thankYouExpense}
                onInput={(e) => setThankYouExpense(e.target.value)}
              />
            </FormField>
            <FormField label={t("Notes")} htmlFor="rfNotes" full>
              <textarea id="rfNotes" rows="3" value={notes} onInput={(e) => setNotes(e.target.value)} />
            </FormField>
          </div>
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
          {editing ? t("Save") : t("Add Referral")}
        </button>
      </div>
    </>
  );
}

export async function openRefModal(id) {
  const editing = Boolean(id);
  await window.App.store.ensureLoaded(DEPS);
  const state = window.App.store.getState();
  const existing = editing ? state.referrals.find((x) => x.id === id) : null;
  if (editing && !existing) {
    window.App.app.toast(window.App.i18n.t("Referral not found."), "danger");
    return;
  }

  const util = window.App.util;
  const initial = existing || {
    referrerId: null,
    referredContactId: null,
    date: util.todayISO(),
    status: "New",
    dealId: null,
    notes: "",
    thankYouSent: false,
    thankYouExpense: 0,
  };
  const contacts = state.contacts.slice().sort((a, b) => a.name.localeCompare(b.name));
  const deals = state.deals.slice().sort((a, b) => (a.name || "").localeCompare(b.name || ""));

  openPreactModal({
    title: editing ? "Edit Referral" : "Add Referral",
    renderContent: (handle) => (
      <ReferralModalBody id={id} initial={initial} contacts={contacts} deals={deals} handle={handle} />
    ),
  });
}

export function ReferralsView() {
  const { t } = useI18n();
  const [search, setSearch] = useState(savedFilters.search);
  const [statusFilter, setStatusFilter] = useState(savedFilters.status);
  const [sort, setSort] = useState(savedFilters.sort);

  const state = window.App.store.getState();
  const all = state.referrals;
  const cur = state.settings.currency;
  const util = window.App.util;
  const derived = window.App.derived;

  const converted = all.filter((r) => r.status === "Closed Won");
  const active = all.filter((r) => !["Closed Won", "Closed Lost"].includes(r.status));
  const convRate = all.length > 0 ? Math.round((converted.length / all.length) * 100) : 0;
  const refDealIds = new Set(all.filter((r) => r.dealId).map((r) => r.dealId));
  const refPipelineValue = state.deals
    .filter((d) => refDealIds.has(d.id) && !derived.isTerminalStage(state, d.stage))
    .reduce((acc, d) => acc + util.num(d.salePrice), 0);

  const contactById = useMemo(
    () => new Map(state.contacts.map((c) => [c.id, c])),
    [state.contacts],
  );
  const dealById = useMemo(
    () => new Map(state.deals.map((d) => [d.id, d])),
    [state.deals],
  );

  const filtered = useMemo(() => {
    let out = all.slice();
    if (search) {
      const q = search.toLowerCase();
      out = out.filter((r) => {
        const from = r.referrerId ? contactById.get(r.referrerId) : null;
        const to = r.referredContactId ? contactById.get(r.referredContactId) : null;
        return (
          (from && from.name.toLowerCase().includes(q)) ||
          (to && to.name.toLowerCase().includes(q)) ||
          (r.notes || "").toLowerCase().includes(q)
        );
      });
    }
    if (statusFilter) out = out.filter((r) => r.status === statusFilter);
    out.sort((a, b) => (sort === "date-asc"
      ? (a.date || "").localeCompare(b.date || "")
      : (b.date || "").localeCompare(a.date || "")));
    return out;
  }, [all, search, statusFilter, sort, contactById]);

  const kpis = [
    { label: t("Total Referrals"), value: all.length },
    { label: t("Active"), value: active.length },
    { label: t("Converted"), value: converted.length, sub: t("{0}% conversion", convRate) },
    { label: t("Referral Pipeline"), value: util.formatCompact(refPipelineValue, cur), sub: t("active deal value") },
  ];

  const countLabel = t(
    "{0} of {1} referral{2}",
    filtered.length,
    all.length,
    all.length === 1 ? "" : "s",
  );

  return (
    <div>
      <PageHeader
        title={t("Referrals")}
        description={t("Track who referred whom, conversion status, and thank-you follow-through.")}
        actions={(
          <button type="button" class="btn btn-primary" id="addRefBtn" onClick={() => openRefModal(null)}>
            <Icon name="plus" /> {t("Add Referral")}
          </button>
        )}
      />

      <StatRow items={kpis} />

      <FilterBar
        searchId="rSearch"
        searchValue={search}
        searchPlaceholder={t("Search referrer or referred…")}
        onSearch={(v) => { savedFilters.search = v; setSearch(v); }}
      >
        <select
          id="rStatus"
          aria-label={t("Status")}
          value={statusFilter}
          onChange={(e) => { savedFilters.status = e.target.value; setStatusFilter(e.target.value); }}
        >
          <option value="">{t("All statuses")}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{t(s)}</option>
          ))}
        </select>
        <select
          id="rSort"
          aria-label={t("Sort")}
          value={sort}
          onChange={(e) => { savedFilters.sort = e.target.value; setSort(e.target.value); }}
        >
          <option value="date-desc">{t("Newest first")}</option>
          <option value="date-asc">{t("Oldest first")}</option>
        </select>
      </FilterBar>

      <Card title={countLabel} zeroPadding>
        {filtered.length === 0 ? (
          all.length === 0 ? (
            <div class="empty">
              <div class="empty-icon"><Icon name="share" /></div>
              <h3>{t("No referrals yet")}</h3>
              <p>{t("Track who referred whom to stay on top of thank-yous and conversion.")}</p>
              <button type="button" class="btn btn-primary" onClick={() => openRefModal(null)}>
                {t("Add Referral")}
              </button>
            </div>
          ) : (
            <div class="empty">
              <h3>{t("No matches")}</h3>
              <p>{t("Adjust your filters.")}</p>
            </div>
          )
        ) : (
          filtered.map((r) => {
            const from = r.referrerId ? contactById.get(r.referrerId) : null;
            const to = r.referredContactId ? contactById.get(r.referredContactId) : null;
            const deal = r.dealId ? dealById.get(r.dealId) : null;
            return (
              <div
                key={r.id}
                class="item-row clickable"
                data-ref-id={r.id}
                onClick={() => openRefModal(r.id)}
              >
                <div class="icon-slot"><Icon name="share" /></div>
                <div class="body">
                  <div class="title">
                    {from ? (
                      <a class="link" href={`#/contacts/${from.id}`} onClick={(e) => e.stopPropagation()}>
                        {from.name}
                      </a>
                    ) : t("Someone")}
                    {" → "}
                    {to ? (
                      <a class="link" href={`#/contacts/${to.id}`} onClick={(e) => e.stopPropagation()}>
                        {to.name}
                      </a>
                    ) : t("Someone")}
                  </div>
                  <div class="sub">
                    <span class={`badge ${STATUS_BADGE[r.status] || "badge-neutral"}`}>{t(r.status)}</span>
                    {r.date ? ` · ${util.formatDate(r.date)}` : ""}
                    {deal ? (
                      <>
                        {" · "}
                        <a class="link" href={`#/pipeline/${deal.id}`} onClick={(e) => e.stopPropagation()}>
                          {deal.name}
                        </a>
                      </>
                    ) : null}
                    {r.thankYouSent ? (
                      <>
                        {" · "}
                        <span class="badge badge-success">{t("Thank-you sent")}</span>
                      </>
                    ) : null}
                    {r.thankYouExpense ? ` · ${t("Gift {0}", util.formatCurrency(r.thankYouExpense, cur))}` : ""}
                  </div>
                </div>
                <div class="meta-right">{r.date ? util.relativeDayLabel(r.date) : "—"}</div>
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
  window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Referrals"); } }]);
  window.App.app.setTopActions("");
  mountPage(container, <LoadingState />);
  await window.App.store.ensureLoaded(DEPS);
  if (seq !== renderSeq || (wasConnected && !container.isConnected)) return;
  mountPage(container, <ReferralsView />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.referrals = { render, openRefModal };
