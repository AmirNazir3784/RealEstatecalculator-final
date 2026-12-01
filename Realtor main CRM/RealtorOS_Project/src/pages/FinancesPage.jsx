import { useEffect, useMemo, useState } from "preact/hooks";
import { mountPage, openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, FilterBar, FormField, Icon, LoadingState, PageHeader, StatRow } from "../components/index.js";

const DEPS = ["income", "expenses", "contacts", "deals"];
export const INCOME_CATS = ["Commission", "Referral Income", "Bonus", "Other"];
export const EXPENSE_CATS = ["Marketing", "Brokerage", "Referral", "Software", "Office", "Travel", "Education", "Other"];

let savedTab = "income";
let savedFilters = { search: "", category: "", sort: "date-desc" };

function FinanceModalBody({ type, id, initial, contacts, deals, currency, handle }) {
  const { t } = useI18n();
  const util = window.App.util;
  const isIncome = type === "income";
  const editing = Boolean(id);
  const cats = isIncome ? INCOME_CATS : EXPENSE_CATS;
  const collection = isIncome ? window.App.store.income : window.App.store.expenses;

  const [description, setDescription] = useState(initial.description || "");
  const [amount, setAmount] = useState(initial.amount ? String(initial.amount) : "");
  const [date, setDate] = useState(initial.date || util.todayISO());
  const [category, setCategory] = useState(initial.category || cats[0]);
  const [contactId, setContactId] = useState(initial.contactId || "");
  const [dealId, setDealId] = useState(initial.dealId || "");
  const [notes, setNotes] = useState(initial.notes || "");
  const [errors, setErrors] = useState({ desc: false, amt: false });
  const [saving, setSaving] = useState(false);

  async function onSave() {
    const trimmed = description.trim();
    const numAmt = util.num(amount);
    const nextErr = { desc: !trimmed, amt: numAmt <= 0 };
    setErrors(nextErr);
    if (nextErr.desc || nextErr.amt) return;

    setSaving(true);
    const patch = {
      description: trimmed,
      amount: numAmt,
      date: date || util.todayISO(),
      category,
      contactId: contactId || null,
      dealId: dealId || null,
      notes,
    };
    try {
      if (editing) {
        await collection.update(id, patch);
        window.App.app.toast(t("Record updated."), "success");
      } else {
        await collection.create(patch);
        window.App.app.toast(t("Record added."), "success");
      }
      handle.close();
      window.App.app.route();
    } catch (err) {
      window.App.app.toast(t("Could not save record: ") + err.message, "danger");
      setSaving(false);
    }
  }

  function onDelete() {
    window.App.app.confirmDialog({
      get title() { return window.App.i18n.t("Delete Record?"); },
      get message() { return window.App.i18n.t("This will permanently delete this finance record."); },
      okLabel: "Delete",
      danger: true,
    }, async () => {
      try {
        await collection.delete(id);
        window.App.app.toast(window.App.i18n.t("Record deleted."), "success");
        handle.close();
        window.App.app.route();
      } catch (err) {
        window.App.app.toast(window.App.i18n.t("Could not delete record: ") + err.message, "danger");
      }
    });
  }

  return (
    <>
      <div class="modal-body">
        <form id="finForm" novalidate>
          <div class="form-grid">
            <FormField
              label={t("Description")}
              htmlFor="ffDesc"
              required
              full
              error={errors.desc ? t("Description is required.") : ""}
            >
              <input
                type="text"
                id="ffDesc"
                value={description}
                onInput={(e) => { setDescription(e.target.value); setErrors((p) => ({ ...p, desc: false })); }}
                required
              />
            </FormField>
            <FormField
              label={`${t("Amount")} (${util.currencySymbol(currency)})`}
              htmlFor="ffAmount"
              required
              error={errors.amt ? t("Amount must be greater than zero.") : ""}
            >
              <input
                type="number"
                id="ffAmount"
                min="0"
                step="0.01"
                value={amount}
                onInput={(e) => { setAmount(e.target.value); setErrors((p) => ({ ...p, amt: false })); }}
                required
              />
            </FormField>
            <FormField label={t("Date")} htmlFor="ffDate">
              <input type="date" id="ffDate" value={date} onInput={(e) => setDate(e.target.value)} />
            </FormField>
            <FormField label={t("Category")} htmlFor="ffCat">
              <select id="ffCat" value={category} onChange={(e) => setCategory(e.target.value)}>
                {cats.map((c) => <option key={c} value={c}>{t(c)}</option>)}
              </select>
            </FormField>
            <FormField label={t("Contact")} htmlFor="ffContact">
              <select id="ffContact" value={contactId} onChange={(e) => setContactId(e.target.value)}>
                <option value="">{t("— none —")}</option>
                {contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </FormField>
            <FormField label={t("Deal")} htmlFor="ffDeal" full>
              <select id="ffDeal" value={dealId} onChange={(e) => setDealId(e.target.value)}>
                <option value="">{t("— none —")}</option>
                {deals.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </FormField>
            <FormField label={t("Notes")} htmlFor="ffNotes" full>
              <textarea id="ffNotes" rows="2" value={notes} onInput={(e) => setNotes(e.target.value)} />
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
          {editing ? t("Save") : (isIncome ? t("Add Income") : t("Add Expense"))}
        </button>
      </div>
    </>
  );
}

export async function openFinanceModal(type, id) {
  const isIncome = type === "income";
  const editing = Boolean(id);
  await window.App.store.ensureLoaded(DEPS);
  const state = window.App.store.getState();
  const existing = editing ? (isIncome ? state.income : state.expenses).find((x) => x.id === id) : null;
  if (editing && !existing) {
    window.App.app.toast(window.App.i18n.t("Record not found."), "danger");
    return;
  }

  const cats = isIncome ? INCOME_CATS : EXPENSE_CATS;
  const initial = existing || {
    description: "",
    amount: 0,
    date: window.App.util.todayISO(),
    category: cats[0],
    contactId: null,
    dealId: null,
    notes: "",
  };
  const contacts = state.contacts.slice().sort((a, b) => a.name.localeCompare(b.name));
  const deals = state.deals.slice().sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  const currency = state.settings.currency;

  openPreactModal({
    title: editing ? (isIncome ? "Edit Income" : "Edit Expense") : (isIncome ? "Add Income" : "Add Expense"),
    renderContent: (handle) => (
      <FinanceModalBody
        type={type}
        id={id}
        initial={initial}
        contacts={contacts}
        deals={deals}
        currency={currency}
        handle={handle}
      />
    ),
  });
}

function calcKPIs(state, util) {
  const today = util.todayISO();
  const thisMonth = today.slice(0, 7);
  const allInc = state.income;
  const allExp = state.expenses;

  const totalIncome = allInc.reduce((t, r) => t + util.num(r.amount), 0);
  const totalExpenses = allExp.reduce((t, r) => t + util.num(r.amount), 0);
  const monthInc = allInc.filter((r) => r.date && r.date.slice(0, 7) === thisMonth).reduce((t, r) => t + util.num(r.amount), 0);
  const monthExp = allExp.filter((r) => r.date && r.date.slice(0, 7) === thisMonth).reduce((t, r) => t + util.num(r.amount), 0);

  return {
    totalIncome,
    totalExpenses,
    netIncome: totalIncome - totalExpenses,
    monthInc,
    monthExp,
    monthNet: monthInc - monthExp,
  };
}

export function FinancesView({ container }) {
  const { t } = useI18n();
  const [tab, setTab] = useState(savedTab);
  const [search, setSearch] = useState(savedFilters.search);
  const [category, setCategory] = useState(savedFilters.category);
  const [sort, setSort] = useState(savedFilters.sort);

  useEffect(() => {
    if (window.App.app.relocatePageHeaders && container && container.id === "page") {
      window.App.app.relocatePageHeaders(container);
    }
  }, [container, tab]);

  const state = window.App.store.getState();
  const util = window.App.util;
  const cur = state.settings.currency;
  const fmt = (v) => util.formatCurrency(v, cur);
  const fmtS = (v) => util.formatCompact(v, cur);
  const kpi = calcKPIs(state, util);

  const all = tab === "income" ? state.income : state.expenses;
  const cats = tab === "income" ? INCOME_CATS : EXPENSE_CATS;
  const contactById = useMemo(() => new Map(state.contacts.map((c) => [c.id, c])), [state.contacts]);
  const dealById = useMemo(() => new Map(state.deals.map((d) => [d.id, d])), [state.deals]);

  const filtered = useMemo(() => {
    let out = all.slice();
    if (search) {
      const q = search.toLowerCase();
      out = out.filter((r) =>
        (r.description || "").toLowerCase().includes(q) ||
        (r.notes || "").toLowerCase().includes(q) ||
        (r.category || "").toLowerCase().includes(q)
      );
    }
    if (category) out = out.filter((r) => r.category === category);
    switch (sort) {
      case "date-asc":
        out.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
        break;
      case "amount-desc":
        out.sort((a, b) => util.num(b.amount) - util.num(a.amount));
        break;
      default:
        out.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    }
    return out;
  }, [all, search, category, sort]);

  const kpis = [
    { key: "tInc", label: t("Total Income"), value: fmtS(kpi.totalIncome), sub: fmt(kpi.totalIncome), valueStyle: { color: "var(--success)" } },
    { key: "tExp", label: t("Total Expenses"), value: fmtS(kpi.totalExpenses), sub: fmt(kpi.totalExpenses), valueStyle: { color: "var(--danger)" } },
    { key: "net", label: t("Net Income"), value: fmtS(kpi.netIncome), sub: fmt(kpi.netIncome), valueStyle: { color: kpi.netIncome >= 0 ? "var(--success)" : "var(--danger)" } },
    { key: "mInc", label: t("This Month Income"), value: fmt(kpi.monthInc) },
    { key: "mExp", label: t("This Month Expenses"), value: fmt(kpi.monthExp) },
    { key: "mNet", label: t("This Month Net"), value: fmt(kpi.monthNet), valueStyle: { color: kpi.monthNet >= 0 ? "var(--success)" : "var(--danger)" } },
  ];

  const kindNoun = tab === "income" ? t("income") : t("expense");
  const countText = t("{0} of {1} {2} record{3}", filtered.length, all.length, tab === "income" ? "income" : "expense", all.length === 1 ? "" : "s");

  return (
    <div>
      <PageHeader
        title={t("Income & Expenses")}
        description={t("Track business income and expenses. All numbers calculated live from your records.")}
        actions={(
          <>
            <button type="button" class="btn" id="addIncBtn" onClick={() => openFinanceModal("income", null)}>
              <Icon name="plus" /> {t("Add Income")}
            </button>
            <button type="button" class="btn btn-primary" id="addExpBtn" onClick={() => openFinanceModal("expenses", null)}>
              <Icon name="plus" /> {t("Add Expense")}
            </button>
          </>
        )}
      />

      <StatRow items={kpis} compact columns={6} />

      <div class="filter-bar">
        <button
          type="button"
          class={`btn btn-sm ${tab === "income" ? "btn-primary" : ""}`}
          id="tabIncome"
          onClick={() => { savedTab = "income"; savedFilters.category = ""; setTab("income"); setCategory(""); }}
        >
          {t("Income")}
        </button>
        <button
          type="button"
          class={`btn btn-sm ${tab === "expenses" ? "btn-primary" : ""}`}
          id="tabExpenses"
          onClick={() => { savedTab = "expenses"; savedFilters.category = ""; setTab("expenses"); setCategory(""); }}
        >
          {t("Expenses")}
        </button>
        <div style={{ flex: 1 }} />
        <div class="search-wrap" style={{ minWidth: "180px" }}>
          <Icon name="search" />
          <input
            type="search"
            id="fSearch"
            placeholder={t("Search…")}
            value={search}
            onInput={(e) => { savedFilters.search = e.target.value; setSearch(e.target.value); }}
          />
        </div>
        <select
          id="fCat"
          aria-label={t("Category")}
          value={category}
          onChange={(e) => { savedFilters.category = e.target.value; setCategory(e.target.value); }}
        >
          <option value="">{t("All categories")}</option>
          {cats.map((c) => <option key={c} value={c}>{t(c)}</option>)}
        </select>
        <select
          id="fSort"
          aria-label={t("Sort")}
          value={sort}
          onChange={(e) => { savedFilters.sort = e.target.value; setSort(e.target.value); }}
        >
          <option value="date-desc">{t("Newest")}</option>
          <option value="date-asc">{t("Oldest")}</option>
          <option value="amount-desc">{t("Highest amount")}</option>
        </select>
      </div>

      <Card title={countText} zeroPadding>
        {filtered.length === 0 ? (
          all.length === 0 ? (
            <div class="empty">
              <div class="empty-icon"><Icon name="wallet" /></div>
              <h3>{t("No {0} records yet", kindNoun)}</h3>
              <p>{t("Add your first {0} record to start tracking your business finances.", kindNoun)}</p>
            </div>
          ) : (
            <div class="empty">
              <h3>{t("No matches")}</h3>
              <p>{t("Adjust your filters.")}</p>
            </div>
          )
        ) : (
          <div class="table-wrap table-wrap-scroll">
            <table class="tbl tbl-responsive">
              <thead>
                <tr>
                  <th>{t("Description")}</th>
                  <th>{t("Category")}</th>
                  <th class="num">{t("Amount")}</th>
                  <th>{t("Date")}</th>
                  <th>{t("Related")}</th>
                  <th class="actions">&nbsp;</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const c = r.contactId ? contactById.get(r.contactId) : null;
                  const d = r.dealId ? dealById.get(r.dealId) : null;
                  return (
                    <tr key={r.id} data-fin-id={r.id}>
                      <td data-label={t("Description")} class="primary-cell">{r.description}</td>
                      <td data-label={t("Category")}><span class="badge badge-neutral">{r.category}</span></td>
                      <td
                        data-label={t("Amount")}
                        class="num"
                        style={{ fontWeight: 600, color: tab === "income" ? "var(--success)" : "var(--danger)" }}
                      >
                        {fmt(r.amount)}
                      </td>
                      <td data-label={t("Date")}>{r.date ? util.formatDate(r.date) : "—"}</td>
                      <td data-label={t("Related")}>
                        {c ? <a class="link" href={`#/contacts/${c.id}`}>{c.name}</a> : null}
                        {c && d ? " · " : null}
                        {d ? <a class="link" href={`#/pipeline/${d.id}`}>{util.truncate(d.name, 20)}</a> : null}
                        {!c && !d ? <span style={{ color: "var(--text-soft)" }}>—</span> : null}
                      </td>
                      <td class="actions" data-label="">
                        <button
                          type="button"
                          class="btn btn-sm btn-ghost"
                          data-edit-fin={r.id}
                          aria-label={t("Edit")}
                          onClick={(e) => { e.stopPropagation(); openFinanceModal(tab, r.id); }}
                        >
                          <Icon name="edit" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

let renderSeq = 0;

export async function render(container) {
  const seq = ++renderSeq;
  const wasConnected = Boolean(container && container.isConnected);
  window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Income & Expenses"); } }]);
  window.App.app.setTopActions("");
  mountPage(container, <LoadingState />);
  await window.App.store.ensureLoaded(DEPS);
  if (seq !== renderSeq || (wasConnected && !container.isConnected)) return;
  mountPage(container, <FinancesView container={container} />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.finances = { render, openFinanceModal, INCOME_CATS, EXPENSE_CATS };
