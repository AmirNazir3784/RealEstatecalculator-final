import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { mountPage, openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import {
  Card,
  CustomFieldsSection,
  EmptyState,
  FilterBar,
  FormField,
  Icon,
  LoadingState,
  PageHeader,
  StatRow,
} from "../components/index.js";

const LIST_DEPS = ["deals", "contacts", "properties"];
const DETAIL_DEPS = ["deals", "contacts", "properties", "milestones", "activities", "tasks", "showings"];
const MODAL_DEPS = ["deals", "contacts", "properties", "teamMembers"];

let savedView = "pipeline";
let savedSearchQ = "";

function stageObj(stageName) {
  const s = window.App.store.getState();
  return s.settings.pipelineStages.find((x) => x.name === stageName) || null;
}

function activeStages() {
  return window.App.store
    .getState()
    .settings.pipelineStages.filter((s) => !s.terminal)
    .sort((a, b) => a.order - b.order);
}

function DealSideBadge({ side }) {
  const cls = side === "Seller" ? "badge-warning" : side === "Dual" ? "badge-info" : "badge-cold";
  return <span class={`badge ${cls}`}>{side}</span>;
}

function CloseDateStatus({ deal }) {
  const st = window.App.derived.dealClosingStatus(window.App.store.getState(), deal);
  if (st.status === "past-due") return <span class="badge badge-overdue">Past due {st.daysPast}d</span>;
  if (st.status === "closing-today") return <span class="badge badge-today">Closing today</span>;
  if (st.status === "this-week") return <span class="badge badge-warning">This week</span>;
  if (st.status === "this-month") return <span class="badge badge-info">This month</span>;
  return null;
}

function activityIcon(type) {
  const t = String(type || "").toLowerCase();
  if (t.includes("call")) return "📞";
  if (t.includes("text")) return "💬";
  if (t.includes("email")) return "✉️";
  if (t.includes("meet")) return "🤝";
  return "📝";
}

/* ─── Deal Form Modal ────────────────────────────────────────────────────────── */
function DealModalBody({ editing, id, initial, cur, contactOptions, propertyOptions, stageOptions, teamMemberOptions, handle }) {
  const { t } = useI18n();
  const U = () => window.App.util;
  const C = () => window.App.commission;
  const S = () => window.App.store;

  const [name, setName] = useState(initial.name || "");
  const [contactId, setContactId] = useState(initial.contactId || "");
  const [propertyId, setPropertyId] = useState(initial.propertyId || "");
  const [side, setSide] = useState(initial.side || "Buyer");
  const [stage, setStage] = useState(initial.stage || "New");
  const [probability, setProbability] = useState(initial.probability || 0);
  const [salePrice, setSalePrice] = useState(initial.salePrice || 0);
  const [commissionRate, setCommissionRate] = useState(initial.commissionRate || 0);
  const [offerDate, setOfferDate] = useState(initial.offerDate || "");
  const [contractDate, setContractDate] = useState(initial.contractDate || "");
  const [closeDate, setCloseDate] = useState(initial.closeDate || "");
  const [teamSplit, setTeamSplit] = useState(initial.teamSplit || 0);
  const [brokerageFee, setBrokerageFee] = useState(initial.brokerageFee || 0);
  const [referralFee, setReferralFee] = useState(initial.referralFee || 0);
  const [taxReserve, setTaxReserve] = useState(initial.taxReserve || 0);
  const [assignedToId, setAssignedToId] = useState(initial.assignedToId || "");
  const [notes, setNotes] = useState(initial.notes || "");

  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const formRef = useRef(null);

  const preview = useMemo(() => {
    const data = {
      salePrice: U().num(salePrice),
      commissionRate: U().num(commissionRate),
      teamSplit: U().num(teamSplit),
      brokerageFee: U().num(brokerageFee),
      referralFee: U().num(referralFee),
      taxReserve: U().num(taxReserve),
      probability: U().num(probability),
    };
    return {
      gross: C().grossGCI(data),
      net: C().netGCI(data),
      weighted: C().weightedGCI(data),
    };
  }, [salePrice, commissionRate, teamSplit, brokerageFee, referralFee, taxReserve, probability]);

  async function onSubmit(e) {
    if (e) e.preventDefault();
    if (saving) return;

    const trimmedName = name.trim();
    const numPrice = U().num(salePrice);
    const numRate = U().num(commissionRate);
    const nextErrors = {};
    if (!trimmedName) nextErrors.name = true;
    if (!contactId) nextErrors.contactId = true;
    if (numPrice <= 0) nextErrors.salePrice = true;
    if (numRate <= 0) nextErrors.commissionRate = true;

    const rootEl = formRef.current || document;
    const missingCustom = window.App.customFieldsUI.findMissingRequired(rootEl, "deal");
    if (missingCustom.length) {
      window.App.app.toast(
        `${missingCustom.join(", ")} ${missingCustom.length === 1 ? "is" : "are"} required.`,
        "danger",
      );
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length || missingCustom.length) return;

    const patch = {
      name: trimmedName,
      contactId,
      propertyId: propertyId || null,
      assignedToId: assignedToId || null,
      side,
      stage,
      probability: U().clamp(U().num(probability), 0, 100),
      offerDate: offerDate || null,
      contractDate: contractDate || null,
      closeDate: closeDate || null,
      salePrice: numPrice,
      commissionRate: numRate,
      teamSplit: U().num(teamSplit),
      brokerageFee: U().num(brokerageFee),
      referralFee: U().num(referralFee),
      taxReserve: U().num(taxReserve),
      notes,
    };
    const customValues = window.App.customFieldsUI.collectValues(rootEl, "deal");

    setSaving(true);
    let savedId = id;
    try {
      if (editing) {
        await S().deals.update(id, patch);
        window.App.app.toast(t("Deal updated."), "success");
      } else {
        const created = await S().deals.create(patch);
        savedId = created.id;
        if (patch.propertyId) {
          const p = S().getState().properties.find((x) => x.id === patch.propertyId);
          if (p && !p.dealId) await S().properties.update(p.id, { dealId: created.id });
        }
        window.App.app.toast(`Added deal "${created.name}".`, "success");
      }
      await S().customFields.setValues("deal", savedId, customValues);
      handle.close();
      window.App.app.route();
    } catch (err) {
      window.App.app.toast(t("Could not save deal: ") + err.message, "danger");
      setSaving(false);
    }
  }

  return (
    <>
      <div class="modal-body">
        <form ref={formRef} id="dealForm" onSubmit={onSubmit} noValidate>
          <div class="form-grid deal-grid">
            <FormField
              label={t("Deal Name")}
              htmlFor="dfName"
              required
              full
              error={errors.name ? t("Deal name is required.") : ""}
            >
              <input
                id="dfName"
                type="text"
                value={name}
                onInput={(e) => setName(e.target.value)}
                placeholder="e.g. John Smith — 123 Oak Street"
                required
                aria-required="true"
                autoFocus
              />
            </FormField>

            <FormField
              label={t("Client (Contact)")}
              htmlFor="dfContact"
              required
              error={errors.contactId ? t("Client is required.") : ""}
            >
              <select id="dfContact" value={contactId} onChange={(e) => setContactId(e.target.value)} required aria-required="true">
                <option value="">— select —</option>
                {contactOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.role})
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label={t("Property")}>
              <select value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
                <option value="">— none —</option>
                {propertyOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.address}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label={t("Side")}>
              <select id="dfSide" value={side} onChange={(e) => setSide(e.target.value)}>
                {["Buyer", "Seller", "Dual"].map((x) => (
                  <option key={x} value={x}>
                    {t(x)}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label={t("Stage")}>
              <select
                value={stage}
                onChange={(e) => {
                  const nextStage = e.target.value;
                  setStage(nextStage);
                  const found = stageOptions.find((st) => st.name === nextStage);
                  if (found && found.probability != null) setProbability(found.probability);
                }}
              >
                {stageOptions.map((st) => (
                  <option key={st.id} value={st.name}>
                    {st.name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label={t("Probability (%)")} >
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                value={probability}
                onInput={(e) => setProbability(e.target.value)}
              />
            </FormField>

            <div class="deal-assigned">
            <FormField label={t("Assigned To")}>
              <select value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)}>
                <option value="">— unassigned —</option>
                {teamMemberOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.active === false ? t(" (inactive)") : ""}
                  </option>
                ))}
              </select>
            </FormField>
            </div>

            <FormField
              label={`${t("Sale Price")} (${U().currencySymbol(cur)})`}
              htmlFor="dfSalePrice"
              required
              error={errors.salePrice ? t("Sale price must be greater than zero.") : ""}
            >
              <input
                id="dfSalePrice"
                type="number"
                min={0}
                step={1000}
                value={salePrice}
                onInput={(e) => setSalePrice(e.target.value)}
                required
                aria-required="true"
              />
            </FormField>

            <FormField
              label={t("Commission Rate (%)")}
              htmlFor="dfRate"
              required
              error={errors.commissionRate ? t("Commission rate must be greater than zero.") : ""}
            >
              <input
                id="dfRate"
                type="number"
                min={0}
                max={100}
                step={0.01}
                value={commissionRate}
                onInput={(e) => setCommissionRate(e.target.value)}
                required
                aria-required="true"
              />
            </FormField>

            <FormField label={t("Close Date")}>
              <input type="date" value={closeDate} onInput={(e) => setCloseDate(e.target.value)} />
            </FormField>

            <FormField label={t("Offer Date")}>
              <input type="date" value={offerDate} onInput={(e) => setOfferDate(e.target.value)} />
            </FormField>

            <FormField label={t("Contract Date")}>
              <input type="date" value={contractDate} onInput={(e) => setContractDate(e.target.value)} />
            </FormField>

            <FormField label={t("Team Split (%)")}>
              <input
                type="number"
                min={0}
                max={100}
                step={0.01}
                value={teamSplit}
                onInput={(e) => setTeamSplit(e.target.value)}
              />
            </FormField>

            <FormField label={t("Brokerage Fee (%)")}>
              <input
                type="number"
                min={0}
                max={100}
                step={0.01}
                value={brokerageFee}
                onInput={(e) => setBrokerageFee(e.target.value)}
              />
            </FormField>

            <FormField label={t("Referral Fee (%)")}>
              <input
                type="number"
                min={0}
                max={100}
                step={0.01}
                value={referralFee}
                onInput={(e) => setReferralFee(e.target.value)}
              />
            </FormField>

            <FormField label={t("Tax Reserve (%)")}>
              <input
                type="number"
                min={0}
                max={100}
                step={0.01}
                value={taxReserve}
                onInput={(e) => setTaxReserve(e.target.value)}
              />
            </FormField>

            <div class="form-field full">
              <div class="calc-preview" aria-live="polite">
                <div class="calc-preview-inner">
                  <div>
                    <span class="k">{t("Gross GCI")}</span>
                    <span class="v">{U().formatCurrency(preview.gross, cur)}</span>
                  </div>
                  <div>
                    <span class="k">{t("Net GCI")}</span>
                    <span class="v">{U().formatCurrency(preview.net, cur)}</span>
                  </div>
                  <div>
                    <span class="k">{t("Weighted")}</span>
                    <span class="v">{U().formatCurrency(preview.weighted, cur)}</span>
                  </div>
                </div>
              </div>
            </div>

            <FormField label={t("Notes")} full>
              <textarea rows={2} value={notes} onInput={(e) => setNotes(e.target.value)} />
            </FormField>
          </div>
          <CustomFieldsSection entity="deal" recordId={editing ? id : null} />
        </form>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" data-role="cancel" onClick={() => handle.close()}>
          {t("Cancel")}
        </button>
        <button type="button" class="btn btn-primary" data-role="save" disabled={saving} onClick={onSubmit}>
          {editing ? t("Save Changes") : t("Add Deal")}
        </button>
      </div>
    </>
  );
}

async function openDealModal(id, prefill) {
  prefill = prefill || {};
  const editing = Boolean(id);
  const S = window.App.store;
  try {
    await S.ensureLoaded(MODAL_DEPS);
  } catch (err) {
    console.error("[openDealModal] Pre-load failed:", err);
    window.App.app.toast(window.App.i18n.t("Could not open this action. Please try again."), "danger");
    return;
  }
  const s = S.getState();
  const existing = editing ? s.deals.find((x) => x.id === id) : null;
  if (editing && !existing) {
    window.App.app.toast(window.App.i18n.t("Deal not found."), "danger");
    return;
  }

  const defaults = (s.settings && s.settings.commissionDefaults) || {};
  const cur = (s.settings && s.settings.currency) || "USD";
  const defaultStage = S.settings && typeof S.settings.getDefaultStage === "function" ? S.settings.getDefaultStage() : null;

  const initial =
    existing ||
    Object.assign(
      {
        name: "",
        contactId: null,
        propertyId: null,
        side: "Buyer",
        stage: defaultStage ? defaultStage.name : "New",
        probability: defaultStage ? defaultStage.probability : 10,
        offerDate: null,
        contractDate: null,
        closeDate: null,
        salePrice: 0,
        commissionRate: defaults.commissionRate,
        teamSplit: defaults.teamSplit,
        brokerageFee: defaults.brokerageFee,
        referralFee: defaults.referralFee,
        taxReserve: defaults.taxReserve,
        notes: "",
        lostReason: "",
      },
      prefill,
    );

  const contactOptions = (s.contacts || []).slice().sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  const propertyOptions = (s.properties || []).slice().sort((a, b) => (a.address || "").localeCompare(b.address || ""));
  const stageOptions = ((s.settings && s.settings.pipelineStages) || []).slice().sort((a, b) => a.order - b.order);
  const teamMemberOptions = (s.teamMembers || [])
    .filter((m) => m.active !== false || m.id === initial.assignedToId)
    .sort((a, b) => (a.name || "").localeCompare(b.name || ""));

  openPreactModal({
    title: editing ? "Edit Deal" : "Add Deal",
    wide: true,
    extraClass: "deal-modal",
    renderContent: (handle) => (
      <DealModalBody
        editing={editing}
        id={id}
        initial={initial}
        cur={cur}
        contactOptions={contactOptions}
        propertyOptions={propertyOptions}
        stageOptions={stageOptions}
        teamMemberOptions={teamMemberOptions}
        handle={handle}
      />
    ),
  });
}

async function openDeleteDealConfirm(id) {
  const S = window.App.store;
  await S.ensureLoaded(["deals"]);
  const deal = S.getState().deals.find((x) => x.id === id);
  if (!deal) {
    window.App.app.toast(window.App.i18n.t("Deal not found."), "danger");
    return;
  }
  let preview;
  try {
    preview = await S.deals.delete(id);
  } catch (err) {
    window.App.app.toast(window.App.i18n.t("Could not check related records: ") + err.message, "danger");
    return;
  }
  window.App.app.confirmDialog(
    {
      title: window.App.i18n.t("Delete Deal?"),
      message: window.App.i18n.html`This will permanently remove <strong>${window.App.i18n.value(() => window.App.util.esc(deal.name))}</strong>.`,
      impact: preview.impact,
      okLabel: "Delete Deal",
      danger: true,
    },
    async () => {
      try {
        const r = await S.deals.delete(id, { force: true });
        if (r.deleted) {
          window.App.app.toast(window.App.i18n.t("Deal deleted."), "success");
          window.App.app.navigate("/pipeline");
        } else {
          window.App.app.toast(window.App.i18n.t("Delete failed."), "danger");
        }
      } catch (err) {
        window.App.app.toast(window.App.i18n.t("Delete failed: ") + err.message, "danger");
      }
    },
  );
}

/* ─── Terminal Deals Table ───────────────────────────────────────────────────── */
function DealsTable({ deals, cur, showNet, state }) {
  const { t } = useI18n();
  const U = window.App.util;
  const C = window.App.commission;
  return (
    <div class="table-wrap table-wrap-scroll table-wrap-mobile-cards">
      <table class="tbl tbl-responsive tbl-mobile-cards deals-mobile-cards">
        <thead>
          <tr>
            <th>{t("Deal")}</th>
            <th>{t("Client")}</th>
            <th>{t("Property")}</th>
            <th class="num">{t("Sale Price")}</th>
            {showNet ? <th class="num">{t("Net GCI")}</th> : <th>{t("Reason")}</th>}
            <th>{t("Close Date")}</th>
          </tr>
        </thead>
        <tbody>
          {deals.map((d) => {
            const c = d.contactId ? state.contacts.find((x) => x.id === d.contactId) : null;
            const p = d.propertyId ? state.properties.find((x) => x.id === d.propertyId) : null;
            return (
              <tr
                key={d.id}
                class="clickable"
                onClick={() => window.App.app.navigate(`/pipeline/${d.id}`)}
              >
                <td data-label={t("Deal")} class="primary-cell">
                  {d.name}
                </td>
                <td data-label={t("Client")}>{c ? c.name : "—"}</td>
                <td data-label={t("Property")}>{p ? p.address : "—"}</td>
                <td data-label={t("Sale Price")} class="num">
                  {d.salePrice ? U.formatCurrency(d.salePrice, cur) : "—"}
                </td>
                {showNet ? (
                  <td data-label={t("Net GCI")} class="num">
                    {U.formatCurrency(C.netGCI(d), cur)}
                  </td>
                ) : (
                  <td data-label={t("Reason")}>{d.lostReason || "—"}</td>
                )}
                <td data-label={t("Close Date")}>
                  {d.closeDate ? U.formatDate(d.closeDate) : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ─── Pipeline View ──────────────────────────────────────────────────────────── */
function PipelineView({ container }) {
  const { t } = useI18n();
  const S = () => window.App.store;
  const U = () => window.App.util;
  const D = () => window.App.derived;
  const C = () => window.App.commission;

  const [loading, setLoading] = useState(true);
  const [view, setView] = useState(savedView);
  const [searchQ, setSearchQ] = useState(savedSearchQ);
  const [draggingId, setDraggingId] = useState(null);
  const [dropStageId, setDropStageId] = useState(null);
  const [, setVersion] = useState(0);

  useEffect(() => {
    savedView = view;
  }, [view]);
  useEffect(() => {
    savedSearchQ = searchQ;
  }, [searchQ]);

  useEffect(() => {
    let alive = true;
    window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Deals Pipeline"); } }]);
    window.App.app.setTopActions("");
    S()
      .ensureLoaded(LIST_DEPS)
      .then(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!loading && window.App.app.relocatePageHeaders && container && container.id === "page") {
      window.App.app.relocatePageHeaders(container);
    }
  }, [loading, container, view]);

  if (loading) return <LoadingState />;

  const s = S().getState();
  const cur = s.settings.currency;
  const glance = D().businessAtAGlance(s);
  const activeForStats = s.deals.filter((d) => !D().isTerminalStage(s, d.stage));
  const dealsMissingMoney = activeForStats.filter(
    (d) => !(U().num(d.salePrice) > 0) || !(U().num(d.commissionRate) > 0),
  ).length;
  const moneySub = (fallback) =>
    glance.activeDealsCount > 0 && dealsMissingMoney > 0
      ? t("Add price & commission to {0} deal(s) to see this", dealsMissingMoney)
      : fallback;

  const q = searchQ.toLowerCase().trim();
  const filtered = !q
    ? s.deals
    : s.deals.filter((d) => {
        const contact = d.contactId ? s.contacts.find((c) => c.id === d.contactId) : null;
        const property = d.propertyId ? s.properties.find((p) => p.id === d.propertyId) : null;
        return (
          (d.name || "").toLowerCase().includes(q) ||
          (contact && contact.name.toLowerCase().includes(q)) ||
          (property && (property.address || "").toLowerCase().includes(q))
        );
      });

  const stages = activeStages();
  const activeOnly = filtered.filter((d) => !D().isTerminalStage(s, d.stage));
  const terminals = filtered.filter((d) => D().isTerminalStage(s, d.stage));
  const closed = terminals
    .filter((d) => D().isTerminalWon(s, d.stage))
    .sort((a, b) => (b.closeDate || "").localeCompare(a.closeDate || ""));
  const lost = terminals
    .filter((d) => D().isTerminalLost(s, d.stage))
    .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));

  async function handleDrop(dealId, stageId) {
    setDropStageId(null);
    setDraggingId(null);
    const currentDeal = S().getState().deals.find((x) => x.id === dealId);
    if (!currentDeal) return;
    const targetStage = S().getState().settings.pipelineStages.find((x) => x.id === stageId);
    if (!targetStage || currentDeal.stage === targetStage.name) return;
    try {
      await S().deals.moveToStage(dealId, stageId);
      window.App.app.toast(`Moved to ${targetStage.name}.`, "success");
      setVersion((v) => v + 1);
    } catch (err) {
      window.App.app.toast(t("Could not move deal: ") + err.message, "danger");
    }
  }

  return (
    <div>
      <PageHeader
        title={t("Deals Pipeline")}
        subtitle={t("Every deal, in every stage, from first contact to closing — drag to move stages, click a card to open it.")}
      >
        <button id="addDealBtn" type="button" class="btn btn-primary" onClick={() => openDealModal(null)}>
          <Icon name="plus" /> {t("Add Deal")}
        </button>
      </PageHeader>

      <StatRow
        className="pipeline-stats"
        items={[
          { label: t("Active Deals"), value: glance.activeDealsCount, sub: t("across active stages") },
          {
            label: t("Pipeline Value"),
            value: U().formatCompact(glance.activePipelineValue, cur),
            sub: glance.activePipelineValue > 0 ? U().formatCurrency(glance.activePipelineValue, cur) : moneySub(U().formatCurrency(glance.activePipelineValue, cur)),
          },
          {
            label: t("Expected Net"),
            value: U().formatCompact(glance.expectedNetCommission, cur),
            sub: glance.expectedNetCommission > 0 ? t("if all deals close") : moneySub(t("if all deals close")),
          },
          {
            label: t("Weighted Pipeline"),
            value: U().formatCompact(glance.expectedWeightedCommission, cur),
            sub: glance.expectedWeightedCommission > 0 ? t("probability-adjusted") : moneySub(t("probability-adjusted")),
          },
        ]}
      />

      <FilterBar
        search={searchQ}
        onSearch={setSearchQ}
        searchPlaceholder={t("Search deal, client, or address…")}
      >
        <div class="view-tabs" role="tablist" aria-label={t("Deal view")}>
          <button
            type="button"
            class={`btn btn-sm ${view === "pipeline" ? "btn-primary" : ""}`}
            role="tab"
            aria-selected={String(view === "pipeline")}
            onClick={() => setView("pipeline")}
          >
            {t("Active Pipeline")}
          </button>
          <button
            type="button"
            id="viewTerminal"
            class={`btn btn-sm ${view === "terminal" ? "btn-primary" : ""}`}
            role="tab"
            aria-selected={String(view === "terminal")}
            onClick={() => setView("terminal")}
          >
            {t("Closed / Lost")}
          </button>
        </div>
      </FilterBar>

      {view === "pipeline" ? (
        activeOnly.length === 0 && !searchQ ? (
          <div class="card">
            <EmptyState
              icon={<Icon name="columns" />}
              title={t("No deals yet")}
              description={t("When you add a deal it shows here with its stage, value and next step.")}
              exampleLabel={t("Example")}
              example={(
                <>
                  <strong>{t("123 Maple Street")}</strong>
                  <span>{t("Ahmed Khan · Viewing · $450,000")}</span>
                </>
              )}
              action={(
                <button id="addDealBtn" type="button" class="btn btn-primary" onClick={() => openDealModal(null)}>
                  {t("+ Add your first deal")}
                </button>
              )}
            />
          </div>
        ) : (
          <div class="kanban-scroll">
            <div class="kanban">
              {stages.map((stage) => {
                const stageDeals = activeOnly.filter((d) => d.stage === stage.name);
                const totalValue = stageDeals.reduce((acc, d) => acc + U().num(d.salePrice), 0);
                const totalNet = stageDeals.reduce((acc, d) => acc + C().netGCI(d), 0);
                return (
                  <section
                    key={stage.id}
                    class={`kanban-col${dropStageId === stage.id ? " drop-target" : ""}`}
                    data-stage-id={stage.id}
                    aria-label={`${stage.name} stage`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dropStageId !== stage.id) setDropStageId(stage.id);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget)) {
                        if (dropStageId === stage.id) setDropStageId(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const dealId = e.dataTransfer.getData("text/plain");
                      handleDrop(dealId, stage.id);
                    }}
                  >
                    <header class="kanban-col-header" style={{ borderTopColor: stage.color }}>
                      <div class="kanban-col-title">
                        <span class="stage-dot" style={{ background: stage.color }} />
                        <span>{stage.name}</span>
                        <span class="kanban-col-count">{stageDeals.length}</span>
                      </div>
                      <div class="kanban-col-sub">
                        {stage.probability}% prob · {U().formatCompact(totalValue, cur)} · Net{" "}
                        {U().formatCompact(totalNet, cur)}
                      </div>
                    </header>
                    <div class="kanban-col-body">
                      {stageDeals.length === 0 ? (
                        <div class="kanban-empty">{t("Drop deals here")}</div>
                      ) : (
                        stageDeals.map((d) => {
                          const c = d.contactId ? s.contacts.find((x) => x.id === d.contactId) : null;
                          const p = d.propertyId ? s.properties.find((x) => x.id === d.propertyId) : null;
                          const gross = C().grossGCI(d);
                          const weighted = C().weightedGCI(d);
                          return (
                            <article
                              key={d.id}
                              class={`kanban-card${draggingId === d.id ? " dragging" : ""}`}
                              data-deal-id={d.id}
                              draggable
                              tabIndex={0}
                              role="button"
                              aria-label={d.name}
                              onClick={(e) => {
                                if (e.target.closest("button, a")) return;
                                window.App.app.navigate(`/pipeline/${d.id}`);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  window.App.app.navigate(`/pipeline/${d.id}`);
                                }
                              }}
                              onDragStart={(e) => {
                                e.dataTransfer.effectAllowed = "move";
                                e.dataTransfer.setData("text/plain", d.id);
                                setDraggingId(d.id);
                              }}
                              onDragEnd={() => {
                                setDraggingId(null);
                                setDropStageId(null);
                              }}
                            >
                              <div class="kanban-card-top">
                                <div class="kanban-card-name">{d.name}</div>
                              </div>
                              <div class="kanban-card-meta">
                                {c && <div class="kanban-card-line">👤 {c.name}</div>}
                                {p && <div class="kanban-card-line">🏠 {p.address}</div>}
                              </div>
                              <div class="kanban-card-money">
                                <div class="kanban-card-price">
                                  {d.salePrice ? U().formatCurrency(d.salePrice, cur) : "—"}
                                </div>
                                <div class="kanban-card-gci">
                                  Gross {U().formatCompact(gross, cur)} · Wt{" "}
                                  {U().formatCompact(weighted, cur)}
                                </div>
                              </div>
                              <div class="kanban-card-bottom">
                                <span class="badge badge-neutral">{d.probability || 0}%</span>
                                <DealSideBadge side={d.side} />
                                {d.closeDate && (
                                  <span class="kanban-card-date">
                                    {U().formatDate(d.closeDate, "short")}
                                  </span>
                                )}
                                <CloseDateStatus deal={d} />
                              </div>
                            </article>
                          );
                        })
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        )
      ) : (
        <div>
          <div class="card" style={{ marginBottom: "20px" }}>
            <div class="card-header">
              <div class="card-title">{t("Closed Deals")}</div>
              <span class="badge badge-success">{closed.length}</span>
            </div>
            <div class="card-body zero">
              {closed.length === 0 ? (
                <div class="empty" style={{ padding: "var(--empty-padding)" }}>
                  <p>{t("No closed deals yet.")}</p>
                </div>
              ) : (
                <DealsTable deals={closed} cur={cur} showNet state={s} />
              )}
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <div class="card-title">{t("Lost Deals")}</div>
              <span class="badge badge-danger">{lost.length}</span>
            </div>
            <div class="card-body zero">
              {lost.length === 0 ? (
                <div class="empty" style={{ padding: "var(--empty-padding)" }}>
                  <p>{t("No lost deals.")}</p>
                </div>
              ) : (
                <DealsTable deals={lost} cur={cur} showNet={false} state={s} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Deal Detail View ───────────────────────────────────────────────────────── */
function DealDetailView({ id }) {
  const { t } = useI18n();
  const S = () => window.App.store;
  const U = () => window.App.util;
  const D = () => window.App.derived;
  const C = () => window.App.commission;

  const [loading, setLoading] = useState(true);
  const [movingStage, setMovingStage] = useState(false);
  const [completingId, setCompletingId] = useState(null);
  const [, setVersion] = useState(0);

  const reload = useCallback(async () => {
    await S().ensureLoaded(DETAIL_DEPS);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    let alive = true;
    S()
      .ensureLoaded(DETAIL_DEPS)
      .then(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id]);

  const s = S().getState();
  const d = !loading ? s.deals.find((x) => x.id === id) : null;

  useEffect(() => {
    if (loading) return;
    if (!d) {
      window.App.app.setBreadcrumbs([
        { get label() { return window.App.i18n.t("Deals"); }, route: "/pipeline" },
        { get label() { return window.App.i18n.t("Not Found"); } },
      ]);
      window.App.app.setTopActions("");
      return;
    }
    window.App.app.setBreadcrumbs([
      { get label() { return window.App.i18n.t("Deals"); }, route: "/pipeline" },
      { label: d.name || "(unnamed deal)" },
    ]);
    window.App.app.setTopActions(
      window.App.i18n.html`
        <button class="btn" id="editDealBtn">${window.App.i18n.value(() => window.App.app.icon("edit"))} Edit</button>
        <button class="btn btn-danger" id="deleteDealBtn">${window.App.i18n.value(() => window.App.app.icon("trash"))} Delete</button>
      `,
    );
    const editBtn = document.getElementById("editDealBtn");
    const delBtn = document.getElementById("deleteDealBtn");
    if (editBtn) editBtn.onclick = () => openDealModal(id);
    if (delBtn) delBtn.onclick = () => openDeleteDealConfirm(id);
  }, [loading, d, id]);

  if (loading) return <LoadingState />;

  if (!d) {
    return (
      <div class="empty">
        <h3>{t("Deal not found")}</h3>
        <a href="#/pipeline" class="btn btn-primary">
          {t("Back to Pipeline")}
        </a>
      </div>
    );
  }

  const cur = s.settings.currency;
  const contact = d.contactId ? s.contacts.find((c) => c.id === d.contactId) : null;
  const property = d.propertyId ? s.properties.find((p) => p.id === d.propertyId) : null;
  const stage = stageObj(d.stage);
  const bd = C().breakdown(d);
  const fmt = (x) => U().formatCurrency(x, cur);

  const milestones = s.milestones.filter((m) => m.dealId === id).sort((a, b) => a.order - b.order);
  const activities = s.activities
    .filter((a) => a.dealId === id)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const tasks = s.tasks.filter((task) => task.dealId === id);
  const showings = s.showings
    .filter((sh) => sh.dealId === id)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  const stageOptions = s.settings.pipelineStages.slice().sort((a, b) => a.order - b.order);
  const currentStageId = (stageOptions.find((st) => st.name === d.stage) || {}).id || "";

  async function handleStageMove(newStageId) {
    setMovingStage(true);
    try {
      await S().deals.moveToStage(id, newStageId);
      window.App.app.toast(t("Stage updated."), "success");
      window.App.app.route();
    } catch (err) {
      window.App.app.toast(t("Could not update stage: ") + err.message, "danger");
      setMovingStage(false);
    }
  }

  async function handleCompleteMilestone(mId) {
    let milestone;
    try {
      milestone = await S().milestones.get(mId);
    } catch (err) {
      window.App.app.toast(t("Could not load milestone: ") + err.message, "danger");
      return;
    }
    if (!milestone) {
      window.App.app.toast(t("This milestone no longer exists."), "danger");
      return;
    }
    const dueNote = milestone.dueDate ? ` It was due ${U().formatDate(milestone.dueDate)}.` : "";
    window.App.app.confirmDialog(
      {
        title: t("Mark Milestone Complete?"),
        message: `Mark "${milestone.name}" complete?${dueNote}`,
        okLabel: t("Mark Complete"),
      },
      async () => {
        setCompletingId(mId);
        try {
          await S().milestones.complete(milestone.id);
          window.App.app.toast(t("Milestone marked complete."), "success");
          await reload();
        } catch (err) {
          window.App.app.toast(t("Could not save: ") + err.message, "danger");
        } finally {
          setCompletingId(null);
        }
      },
    );
  }

  return (
    <div>
      <div dangerouslySetInnerHTML={{ __html: window.App.app.backLink("/pipeline", "Deals Pipeline") }} />

      <div class="detail-grid">
        <div class="col">
          {/* Hero */}
          <div class="card">
            <div class="profile-hero">
              <div class="name">{d.name}</div>
              <div class="subline">
                <span class="stage-pill">
                  <span class="stage-dot" style={{ background: stage ? stage.color : "#94A3B8" }} />
                  {d.stage}
                </span>
                <span>·</span>
                <DealSideBadge side={d.side} />
                <span>·</span>
                <span>{d.probability || 0}% probability</span>
                {d.closeDate && (
                  <>
                    <span>·</span>
                    <span>Close {U().formatDate(d.closeDate)}</span>
                  </>
                )}
                <CloseDateStatus deal={d} />
              </div>
            </div>
            <div class="card-body">
              <div class="meta">
                <div>
                  <div class="k">{t("Client")}</div>
                  <div class="v">
                    {contact ? (
                      <a class="link" href={`#/contacts/${contact.id}`}>
                        {contact.name}
                      </a>
                    ) : (
                      <span style={{ color: "var(--text-soft)" }}>—</span>
                    )}
                  </div>
                </div>
                <div>
                  <div class="k">{t("Property")}</div>
                  <div class="v">
                    {property ? (
                      <a class="link" href={`#/properties/${property.id}`}>
                        {property.address}
                      </a>
                    ) : (
                      <span style={{ color: "var(--text-soft)" }}>—</span>
                    )}
                  </div>
                </div>
                <div>
                  <div class="k">{t("Side")}</div>
                  <div class="v">{d.side}</div>
                </div>
                <div>
                  <div class="k">{t("Stage")}</div>
                  <div class="v">{d.stage}</div>
                </div>
              </div>

              {d.notes && (
                <div style={{ marginTop: "18px", paddingTop: "18px", borderTop: "1px solid var(--border)" }}>
                  <div
                    class="k"
                    style={{
                      fontSize: "var(--font-size-xs)",
                      color: "var(--text-muted)",
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                      fontWeight: 600,
                      marginBottom: "6px",
                    }}
                  >
                    {t("Notes")}
                  </div>
                  <div style={{ whiteSpace: "pre-wrap" }}>{d.notes}</div>
                </div>
              )}

              {d.lostReason && (
                <div style={{ marginTop: "18px", paddingTop: "18px", borderTop: "1px solid var(--border)" }}>
                  <div
                    class="k"
                    style={{
                      fontSize: "var(--font-size-xs)",
                      color: "var(--danger)",
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                      fontWeight: 600,
                      marginBottom: "6px",
                    }}
                  >
                    {t("Lost Reason")}
                  </div>
                  <div>{d.lostReason}</div>
                </div>
              )}
            </div>
          </div>

          {/* Transaction */}
          <Card title={t("Transaction")}>
            <div class="stat-row" style={{ margin: 0 }}>
              <div class="stat-card">
                <div class="k">{t("Sale Price")}</div>
                <div class="v">{d.salePrice ? fmt(d.salePrice) : "—"}</div>
              </div>
              <div class="stat-card">
                <div class="k">{t("Offer Date")}</div>
                <div class="v">{d.offerDate ? U().formatDate(d.offerDate) : "—"}</div>
              </div>
              <div class="stat-card">
                <div class="k">{t("Contract Date")}</div>
                <div class="v">{d.contractDate ? U().formatDate(d.contractDate) : "—"}</div>
              </div>
              <div class="stat-card">
                <div class="k">{t("Close Date")}</div>
                <div class="v">{d.closeDate ? U().formatDate(d.closeDate) : "—"}</div>
              </div>
            </div>
          </Card>

          {/* Commission Breakdown */}
          <Card title={t("Commission Breakdown")}>
            <div class="calc-table" role="table" aria-label={t("Commission calculation")}>
              <div class="calc-row calc-input">
                <div class="calc-label">{t("Sale Price")}</div>
                <div class="calc-op" />
                <div class="calc-value">{fmt(bd.salePrice)}</div>
              </div>
              <div class="calc-row calc-input">
                <div class="calc-label">{t("Commission Rate")}</div>
                <div class="calc-op">×</div>
                <div class="calc-value">
                  {U().formatPercent(bd.commissionRate, bd.commissionRate % 1 === 0 ? 0 : 2)}
                </div>
              </div>
              <div class="calc-row calc-sum">
                <div class="calc-label">{t("Gross GCI")}</div>
                <div class="calc-op">=</div>
                <div class="calc-value">{fmt(bd.gross)}</div>
              </div>
              <div class="calc-row calc-deduct">
                <div class="calc-label">Team Split ({U().formatPercent(bd.deductions.teamSplitPct)})</div>
                <div class="calc-op">−</div>
                <div class="calc-value">{fmt(bd.deductions.teamSplitAmt)}</div>
              </div>
              <div class="calc-row calc-deduct">
                <div class="calc-label">
                  Brokerage Fee ({U().formatPercent(bd.deductions.brokerageFeePct)})
                </div>
                <div class="calc-op">−</div>
                <div class="calc-value">{fmt(bd.deductions.brokerageFeeAmt)}</div>
              </div>
              <div class="calc-row calc-deduct">
                <div class="calc-label">
                  Referral Fee ({U().formatPercent(bd.deductions.referralFeePct)})
                </div>
                <div class="calc-op">−</div>
                <div class="calc-value">{fmt(bd.deductions.referralFeeAmt)}</div>
              </div>
              <div class="calc-row calc-deduct">
                <div class="calc-label">
                  Tax Reserve ({U().formatPercent(bd.deductions.taxReservePct)})
                </div>
                <div class="calc-op">−</div>
                <div class="calc-value">{fmt(bd.deductions.taxReserveAmt)}</div>
              </div>
              <div class="calc-row calc-total">
                <div class="calc-label">{t("Net GCI (your take-home)")}</div>
                <div class="calc-op">=</div>
                <div class="calc-value">{fmt(bd.net)}</div>
              </div>
              <div class="calc-row calc-weighted">
                <div class="calc-label">Weighted GCI (Gross × {bd.probability}% probability)</div>
                <div class="calc-op" />
                <div class="calc-value">{fmt(bd.weighted)}</div>
              </div>
            </div>
            <p class="calc-disclaimer">
              {t("These calculations are estimates based on your inputs and are not tax, legal, brokerage, or financial advice.")}
            </p>
          </Card>

          {/* Milestones */}
          <div class="card">
            <div class="card-header">
              <div class="card-title">{t("Milestones")}</div>
              <span class="badge badge-neutral">
                {milestones.filter((m) => m.status === "Complete").length} of {milestones.length}
              </span>
            </div>
            <div class="card-body zero">
              {milestones.length === 0 ? (
                <div class="empty" style={{ padding: "var(--empty-padding)" }}>
                  <p>{t("No milestones for this deal.")}</p>
                </div>
              ) : (
                milestones.map((m) => {
                  const ms = D().milestoneStatus(m);
                  const isComplete = ms.status === "complete";
                  const isOverdue = ms.status === "overdue";
                  return (
                    <div key={m.id} class="item-row">
                      <div
                        class="icon-slot"
                        style={{
                          background: isComplete
                            ? "var(--success-soft)"
                            : isOverdue
                              ? "var(--danger-soft)"
                              : "var(--accent-soft)",
                          color: isComplete
                            ? "var(--success)"
                            : isOverdue
                              ? "var(--danger)"
                              : "var(--accent)",
                        }}
                      >
                        {isComplete ? "✓" : m.order}
                      </div>
                      <div class="body">
                        <div class="title" style={isComplete ? { color: "var(--text-muted)" } : undefined}>
                          {m.name}
                        </div>
                        <div class="sub">
                          {m.dueDate ? `Due ${U().formatDate(m.dueDate)}` : t("No date set")}
                          {isComplete && (
                            <>
                              {" · "}
                              <span class="badge badge-success">{t("Complete")}</span>
                            </>
                          )}
                          {isOverdue && (
                            <>
                              {" · "}
                              <span class="badge badge-overdue">
                                {ms.daysOverdue} day{ms.daysOverdue === 1 ? "" : "s"} overdue
                              </span>
                            </>
                          )}
                          {ms.status === "due-today" && (
                            <>
                              {" · "}
                              <span class="badge badge-today">{t("Due today")}</span>
                            </>
                          )}
                          {ms.status === "upcoming" && (
                            <>
                              {" · "}
                              <span class="badge badge-upcoming">{t("Upcoming")}</span>
                            </>
                          )}
                        </div>
                      </div>
                      {!isComplete && (
                        <button
                          type="button"
                          class="btn btn-sm"
                          data-complete-milestone={m.id}
                          disabled={completingId === m.id}
                          onClick={() => handleCompleteMilestone(m.id)}
                        >
                          {t("Mark complete")}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Activity Timeline */}
          <div class="card">
            <div class="card-header">
              <div class="card-title">{t("Activity Timeline")}</div>
              <span class="badge badge-neutral">{activities.length}</span>
            </div>
            <div class="card-body zero">
              {activities.length === 0 ? (
                <div class="empty" style={{ padding: "var(--empty-padding)" }}>
                  <p>{t("No activities logged for this deal.")}</p>
                </div>
              ) : (
                activities.slice(0, 10).map((a) => (
                  <div key={a.id} class="item-row">
                    <div class="icon-slot">{activityIcon(a.type)}</div>
                    <div class="body">
                      <div class="title">{a.subject || a.type}</div>
                      <div class="sub">
                        {a.type}
                        {a.notes ? ` · ${U().truncate(a.notes, 80)}` : ""}
                      </div>
                    </div>
                    <div class="meta-right">
                      {a.date ? U().relativeDayLabel(a.date.slice(0, 10)) : "—"}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Showings */}
          <div class="card">
            <div class="card-header">
              <div class="card-title">{t("Showings")}</div>
              <span class="badge badge-neutral">{showings.length}</span>
            </div>
            <div class="card-body zero">
              {showings.length === 0 ? (
                <div class="empty" style={{ padding: "var(--empty-padding)" }}>
                  <p>{t("No showings for this deal.")}</p>
                </div>
              ) : (
                showings.map((sh) => {
                  const c = sh.contactId ? s.contacts.find((x) => x.id === sh.contactId) : null;
                  const p = sh.propertyId ? s.properties.find((x) => x.id === sh.propertyId) : null;
                  return (
                    <div key={sh.id} class="item-row">
                      <div class="icon-slot">
                        <Icon name="cal" />
                      </div>
                      <div class="body">
                        <div class="title">{p ? p.address : "—"}</div>
                        <div class="sub">
                          {U().formatDate(sh.date)} · {sh.startTime || ""} · {c ? c.name : ""}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Tasks */}
          <div class="card">
            <div class="card-header">
              <div class="card-title">{t("Tasks")}</div>
              <span class="badge badge-neutral">
                {tasks.filter((task) => task.status !== "Completed").length} open
              </span>
            </div>
            <div class="card-body zero">
              {tasks.length === 0 ? (
                <div class="empty" style={{ padding: "var(--empty-padding)" }}>
                  <p>{t("No tasks for this deal.")}</p>
                </div>
              ) : (
                tasks.map((task) => {
                  const overdue =
                    task.dueDate && task.dueDate < U().todayISO() && task.status !== "Completed";
                  return (
                    <div key={task.id} class="item-row">
                      <div
                        class="icon-slot"
                        style={{
                          background:
                            task.status === "Completed"
                              ? "var(--success-soft)"
                              : overdue
                                ? "var(--danger-soft)"
                                : "var(--accent-soft)",
                          color:
                            task.status === "Completed"
                              ? "var(--success)"
                              : overdue
                                ? "var(--danger)"
                                : "var(--accent)",
                        }}
                      >
                        <Icon name="check" />
                      </div>
                      <div class="body">
                        <div
                          class="title"
                          style={
                            task.status === "Completed"
                              ? { textDecoration: "line-through", color: "var(--text-muted)" }
                              : undefined
                          }
                        >
                          {task.title}
                        </div>
                        <div class="sub">
                          {task.priority} · {task.status}
                          {task.dueDate ? ` · Due ${U().formatDate(task.dueDate)}` : ""}
                          {overdue && (
                            <>
                              {" · "}
                              <span class="badge badge-overdue">{t("Overdue")}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <div class="col">
          <Card title={t("Move Stage")}>
            <div class="form-field">
              <label for="stageMove">{t("Current stage")}</label>
              <select
                id="stageMove"
                value={currentStageId}
                disabled={movingStage}
                onChange={(e) => handleStageMove(e.target.value)}
              >
                {stageOptions.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} ({st.probability}%)
                  </option>
                ))}
              </select>
              <div class="hint">
                {t("Probability auto-updates unless you've overridden it. Moving to Closed fills the close date automatically.")}
              </div>
            </div>
          </Card>

          <Card title={t("Quick Actions")}>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <button
                type="button"
                class="btn btn-primary btn-block"
                onClick={() => window.App.pages.contacts.openActivityModal({ contactId: d.contactId, dealId: id })}
              >
                <Icon name="plus" /> {t("Log Activity")}
              </button>
              <button
                type="button"
                class="btn btn-block"
                onClick={() => window.App.pages.contacts.openTaskModal({ contactId: d.contactId, dealId: id })}
              >
                <Icon name="plus" /> {t("Add Task")}
              </button>
              <button
                type="button"
                class="btn btn-block"
                onClick={() =>
                  window.App.pages.contacts.openShowingModal({
                    contactId: d.contactId,
                    propertyId: d.propertyId,
                    dealId: id,
                  })
                }
              >
                <Icon name="plus" /> {t("Schedule Showing")}
              </button>
            </div>
          </Card>

          <Card title={t("Summary")}>
            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div>
                <div
                  class="k"
                  style={{
                    fontSize: "var(--font-size-xs)",
                    color: "var(--text-muted)",
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    fontWeight: 600,
                  }}
                >
                  {t("Milestones complete")}
                </div>
                <div style={{ fontSize: "var(--font-size-xl)", fontWeight: 700 }}>
                  {milestones.filter((m) => m.status === "Complete").length} / {milestones.length}
                </div>
              </div>
              <div>
                <div
                  class="k"
                  style={{
                    fontSize: "var(--font-size-xs)",
                    color: "var(--text-muted)",
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    fontWeight: 600,
                  }}
                >
                  {t("Open tasks")}
                </div>
                <div style={{ fontSize: "var(--font-size-xl)", fontWeight: 700 }}>
                  {tasks.filter((task) => task.status !== "Completed").length}
                </div>
              </div>
              <div>
                <div
                  class="k"
                  style={{
                    fontSize: "var(--font-size-xs)",
                    color: "var(--text-muted)",
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    fontWeight: 600,
                  }}
                >
                  {t("Activities logged")}
                </div>
                <div style={{ fontSize: "var(--font-size-xl)", fontWeight: 700 }}>
                  {activities.length}
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function renderPipeline(container) {
  mountPage(container, <PipelineView container={container} />);
}

function renderDealDetail(container, id) {
  mountPage(container, <DealDetailView id={id} />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.deals = {
  renderPipeline,
  renderDealDetail,
  openDealModal,
  openDeleteDealConfirm,
};
