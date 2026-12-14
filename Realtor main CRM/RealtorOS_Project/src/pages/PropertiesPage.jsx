import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { mountPage, openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, CustomFieldsSection, EmptyState, FilterBar, FormField, Icon, LoadingState, PageHeader, StatRow } from "../components/index.js";

const DETAIL_DEPS = ["properties", "contacts", "deals", "activities", "showings", "tasks"];
const PROPERTY_STATUSES = ["Coming Soon", "Active", "Under Contract", "Sold", "Off Market"];
const STATUS_BADGE = {
  "Coming Soon": "badge-info",
  "Active": "badge-success",
  "Under Contract": "badge-warning",
  "Sold": "badge-neutral",
  "Off Market": "badge-neutral",
};

let savedFilters = { search: "", status: "", sort: "listing-desc" };

function PropertyStatusBadge({ status }) {
  const { t } = useI18n();
  return <span class={`badge ${STATUS_BADGE[status] || "badge-neutral"}`}>{t(status)}</span>;
}

function SafeUrl({ raw }) {
  const util = window.App.util;
  const value = String(raw || "").trim();
  if (!value) return <span style={{ color: "var(--text-soft)" }}>—</span>;
  if (!/^https?:\/\//i.test(value)) {
    return <span title="Only http:// and https:// links are clickable">{util.truncate(value, 40)}</span>;
  }
  return (
    <a href={value} target="_blank" rel="noopener noreferrer" class="link">
      {util.truncate(value, 40)}
    </a>
  );
}

function PropertyModalBody({ id, initial, currency, contacts, handle }) {
  const { t } = useI18n();
  const util = window.App.util;
  const formRef = useRef(null);
  const editing = Boolean(id);

  const [address, setAddress] = useState(initial.address || "");
  const [mls, setMls] = useState(initial.mls || "");
  const [status, setStatus] = useState(initial.status || "Active");
  const [listPrice, setListPrice] = useState(String(initial.listPrice || 0));
  const [offerPrice, setOfferPrice] = useState(String(initial.offerPrice || 0));
  const [beds, setBeds] = useState(initial.beds ? String(initial.beds) : "");
  const [baths, setBaths] = useState(initial.baths ? String(initial.baths) : "");
  const [sqft, setSqft] = useState(initial.sqft ? String(initial.sqft) : "");
  const [listingDate, setListingDate] = useState(initial.listingDate || "");
  const [targetClose, setTargetClose] = useState(initial.targetClose || "");
  const [contactId, setContactId] = useState(initial.contactId || "");
  const [url, setUrl] = useState(initial.url || "");
  const [notes, setNotes] = useState(initial.notes || "");
  const [addressErr, setAddressErr] = useState(false);
  const [saving, setSaving] = useState(false);

  async function onSave() {
    const trimmed = address.trim();
    if (!trimmed) {
      setAddressErr(true);
      return;
    }
    setAddressErr(false);
    const scope = formRef.current || document;
    const cfUi = window.App.customFieldsUI;
    if (cfUi) {
      const missing = cfUi.findMissingRequired(scope, "property");
      if (missing.length) {
        window.App.app.toast(
          `${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} required.`,
          "danger",
        );
        return;
      }
    }

    const customValues = cfUi ? cfUi.collectValues(scope, "property") : {};
    const patch = {
      address: trimmed,
      mls: mls.trim(),
      status,
      listPrice: util.num(listPrice),
      offerPrice: util.num(offerPrice),
      beds: util.num(beds),
      baths: util.num(baths),
      sqft: util.num(sqft),
      listingDate: listingDate || null,
      targetClose: targetClose || null,
      contactId: contactId || null,
      url: url.trim(),
      notes,
    };

    setSaving(true);
    let savedId = id;
    try {
      if (editing) {
        await window.App.store.properties.update(id, patch);
        window.App.app.toast(t("Property updated."), "success");
      } else {
        const created = await window.App.store.properties.create(patch);
        savedId = created.id;
        window.App.app.toast(t("Added {0}.", created.address), "success");
      }
      if (savedId && window.App.store.customFields) {
        await window.App.store.customFields.setValues("property", savedId, customValues);
      }
      handle.close();
      window.App.app.route();
    } catch (err) {
      window.App.app.toast(t("Could not save property: ") + err.message, "danger");
      setSaving(false);
    }
  }

  return (
    <>
      <div class="modal-body">
        <form id="propForm" ref={formRef} novalidate>
          <div class="form-grid">
            <FormField
              label={t("Address")}
              htmlFor="pfAddress"
              required
              full
              error={addressErr ? t("Address is required.") : ""}
            >
              <input
                type="text"
                id="pfAddress"
                value={address}
                onInput={(e) => { setAddress(e.target.value); setAddressErr(false); }}
                required
              />
            </FormField>
            <FormField label="MLS" htmlFor="pfMls">
              <input type="text" id="pfMls" value={mls} onInput={(e) => setMls(e.target.value)} />
            </FormField>
            <FormField label={t("Status")} htmlFor="pfStatus">
              <select id="pfStatus" value={status} onChange={(e) => setStatus(e.target.value)}>
                {PROPERTY_STATUSES.map((s) => <option key={s} value={s}>{t(s)}</option>)}
              </select>
            </FormField>
            <FormField label={`${t("List Price")} (${util.currencySymbol(currency)})`} htmlFor="pfListPrice">
              <input type="number" id="pfListPrice" value={listPrice} min="0" step="1000" onInput={(e) => setListPrice(e.target.value)} />
            </FormField>
            <FormField label={`${t("Offer Price")} (${util.currencySymbol(currency)})`} htmlFor="pfOfferPrice">
              <input type="number" id="pfOfferPrice" value={offerPrice} min="0" step="1000" onInput={(e) => setOfferPrice(e.target.value)} />
            </FormField>
            <FormField label={t("Beds")} htmlFor="pfBeds">
              <input type="number" id="pfBeds" value={beds} min="0" step="1" onInput={(e) => setBeds(e.target.value)} />
            </FormField>
            <FormField label={t("Baths")} htmlFor="pfBaths">
              <input type="number" id="pfBaths" value={baths} min="0" step="0.5" onInput={(e) => setBaths(e.target.value)} />
            </FormField>
            <FormField label={t("Sq Ft")} htmlFor="pfSqft">
              <input type="number" id="pfSqft" value={sqft} min="0" step="10" onInput={(e) => setSqft(e.target.value)} />
            </FormField>
            <FormField label={t("Listing Date")} htmlFor="pfListDate">
              <input type="date" id="pfListDate" value={listingDate} onInput={(e) => setListingDate(e.target.value)} />
            </FormField>
            <FormField label={t("Target Close")} htmlFor="pfTargetClose">
              <input type="date" id="pfTargetClose" value={targetClose} onInput={(e) => setTargetClose(e.target.value)} />
            </FormField>
            <FormField label={t("Client")} htmlFor="pfContact">
              <select id="pfContact" value={contactId} onChange={(e) => setContactId(e.target.value)}>
                <option value="">{t("— none —")}</option>
                {contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </FormField>
            <FormField label="URL" htmlFor="pfUrl">
              <input type="url" id="pfUrl" value={url} placeholder="https://…" onInput={(e) => setUrl(e.target.value)} />
            </FormField>
            <FormField label={t("Notes")} htmlFor="pfNotes" full>
              <textarea id="pfNotes" rows="3" value={notes} onInput={(e) => setNotes(e.target.value)} />
            </FormField>
          </div>
          <CustomFieldsSection entity="property" recordId={editing ? id : null} />
        </form>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" data-role="cancel" onClick={() => handle.close()}>
          {t("Cancel")}
        </button>
        <button type="button" class="btn btn-primary" data-role="save" disabled={saving} onClick={onSave}>
          {editing ? t("Save Changes") : t("Add Property")}
        </button>
      </div>
    </>
  );
}

export async function openPropertyModal(id, prefill) {
  const editing = Boolean(id);
  await window.App.store.ensureLoaded(["properties", "contacts"]);
  const state = window.App.store.getState();
  const existing = editing ? state.properties.find((x) => x.id === id) : null;
  if (editing && !existing) {
    window.App.app.toast(window.App.i18n.t("Property not found."), "danger");
    return;
  }

  const initial = existing || Object.assign({
    address: "",
    mls: "",
    url: "",
    status: "Active",
    listPrice: 0,
    offerPrice: 0,
    beds: 0,
    baths: 0,
    sqft: 0,
    listingDate: null,
    targetClose: null,
    contactId: null,
    dealId: null,
    notes: "",
  }, prefill || {});

  const contacts = state.contacts.slice().sort((a, b) => a.name.localeCompare(b.name));
  openPreactModal({
    title: editing ? "Edit Property" : "Add Property",
    renderContent: (handle) => (
      <PropertyModalBody
        id={id}
        initial={initial}
        currency={state.settings.currency}
        contacts={contacts}
        handle={handle}
      />
    ),
  });
}

async function openDeletePropertyConfirm(id) {
  await window.App.store.ensureLoaded(["properties"]);
  const prop = window.App.store.getState().properties.find((x) => x.id === id);
  if (!prop) {
    window.App.app.toast(window.App.i18n.t("Property not found."), "danger");
    return;
  }

  let preview;
  try {
    preview = await window.App.store.properties.delete(id);
  } catch (err) {
    window.App.app.toast(window.App.i18n.t("Could not check related records: ") + err.message, "danger");
    return;
  }

  window.App.app.confirmDialog({
    get title() { return window.App.i18n.t("Delete Property?"); },
    message: window.App.i18n.html`This will permanently remove <strong>${window.App.i18n.value(() => window.App.util.esc(prop.address))}</strong>.`,
    impact: preview.impact,
    okLabel: "Delete Property",
    danger: true,
  }, async () => {
    try {
      const r = await window.App.store.properties.delete(id, { force: true });
      if (r.deleted) {
        window.App.app.toast(window.App.i18n.t("Property deleted."), "success");
        window.App.app.navigate("/properties");
      } else {
        window.App.app.toast(window.App.i18n.t("Delete failed."), "danger");
      }
    } catch (err) {
      window.App.app.toast(window.App.i18n.t("Delete failed: ") + err.message, "danger");
    }
  });
}

export function PropertiesListView() {
  const { t } = useI18n();
  const [search, setSearch] = useState(savedFilters.search);
  const [statusFilter, setStatusFilter] = useState(savedFilters.status);
  const [sort, setSort] = useState(savedFilters.sort);

  const state = window.App.store.getState();
  const util = window.App.util;
  const derived = window.App.derived;
  const all = state.properties;
  const cur = state.settings.currency;
  const contactById = useMemo(() => new Map(state.contacts.map((c) => [c.id, c])), [state.contacts]);

  const filtered = useMemo(() => {
    let out = all.slice();
    if (search) {
      const q = search.toLowerCase();
      out = out.filter((p) => (p.address || "").toLowerCase().includes(q) || (p.mls || "").toLowerCase().includes(q));
    }
    if (statusFilter) out = out.filter((p) => p.status === statusFilter);
    switch (sort) {
      case "listing-asc":
        out.sort((a, b) => (a.listingDate || "9999").localeCompare(b.listingDate || "9999"));
        break;
      case "price-desc":
        out.sort((a, b) => util.num(b.listPrice) - util.num(a.listPrice));
        break;
      case "price-asc":
        out.sort((a, b) => util.num(a.listPrice) - util.num(b.listPrice));
        break;
      case "address-asc":
        out.sort((a, b) => (a.address || "").localeCompare(b.address || ""));
        break;
      default:
        out.sort((a, b) => (b.listingDate || "").localeCompare(a.listingDate || ""));
    }
    return out;
  }, [all, search, statusFilter, sort]);

  const countLabel = t("{0} of {1} propert{2}", filtered.length, all.length, all.length === 1 ? "y" : "ies");

  return (
    <div>
      <PageHeader
        title={t("Properties")}
        description={t("Every property tied to your business — active listings, buyer interests, coming-soon, under contract, and sold homes.")}
        actions={(
          <button type="button" class="btn btn-primary" id="addPropertyBtn" onClick={() => openPropertyModal(null)}>
            <Icon name="plus" /> {t("Add Property")}
          </button>
        )}
      />

      <FilterBar
        searchId="pSearch"
        searchValue={search}
        searchPlaceholder={t("Search address or MLS…")}
        onSearch={(v) => { savedFilters.search = v; setSearch(v); }}
      >
        <select
          id="pStatus"
          aria-label={t("Filter by status")}
          value={statusFilter}
          onChange={(e) => { savedFilters.status = e.target.value; setStatusFilter(e.target.value); }}
        >
          <option value="">{t("All statuses")}</option>
          {PROPERTY_STATUSES.map((s) => <option key={s} value={s}>{t(s)}</option>)}
        </select>
        <select
          id="pSort"
          aria-label={t("Sort by")}
          value={sort}
          onChange={(e) => { savedFilters.sort = e.target.value; setSort(e.target.value); }}
        >
          <option value="listing-desc">{t("Newest Listing")}</option>
          <option value="listing-asc">{t("Oldest Listing")}</option>
          <option value="price-desc">{t("Highest Price")}</option>
          <option value="price-asc">{t("Lowest Price")}</option>
          <option value="address-asc">{t("Address (A–Z)")}</option>
        </select>
      </FilterBar>

      <Card title={countLabel} zeroPadding>
        {filtered.length === 0 ? (
          all.length === 0 ? (
            <div class="empty">
              <div class="empty-icon"><Icon name="home" /></div>
              <h3>{t("No properties yet")}</h3>
              <p>{t("Add your first property — listings, buyer targets, coming-soon inventory. Properties link back to contacts and deals automatically.")}</p>
              <button type="button" class="btn btn-primary" onClick={() => openPropertyModal(null)}>
                {t("Add Your First Property")}
              </button>
            </div>
          ) : (
            <div class="empty">
              <h3>{t("No matches")}</h3>
              <p>{t("Try adjusting your filters.")}</p>
            </div>
          )
        ) : (
          <div class="table-wrap">
            <table class="tbl tbl-responsive">
              <thead>
                <tr>
                  <th>{t("Address")}</th>
                  <th>{t("Status")}</th>
                  <th class="num">{t("List Price")}</th>
                  <th>{t("Beds/Baths")}</th>
                  <th class="num">{t("Sq Ft")}</th>
                  <th>{t("Client")}</th>
                  <th>{t("Days on Market")}</th>
                  <th class="actions">&nbsp;</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => {
                  const contact = p.contactId ? contactById.get(p.contactId) : null;
                  const dom = derived.daysOnMarket(p);
                  return (
                    <tr
                      key={p.id}
                      class="clickable"
                      data-id={p.id}
                      onClick={(e) => {
                        if (e.target.closest("button, a")) return;
                        window.App.app.navigate(`/properties/${p.id}`);
                      }}
                    >
                      <td data-label={t("Address")} class="primary-cell">
                        <a href={`#/properties/${p.id}`} class="link">{p.address}</a>
                        {p.mls ? (
                          <span style={{ color: "var(--text-soft)", fontSize: "var(--font-size-xs)", fontWeight: 500, marginLeft: "6px" }}>
                            {p.mls}
                          </span>
                        ) : null}
                      </td>
                      <td data-label={t("Status")}><PropertyStatusBadge status={p.status} /></td>
                      <td class="num" data-label={t("List Price")}>{p.listPrice ? util.formatCurrency(p.listPrice, cur) : "—"}</td>
                      <td data-label={t("Beds/Baths")}>{p.beds || p.baths ? `${p.beds || "—"} / ${p.baths || "—"}` : "—"}</td>
                      <td class="num" data-label={t("Sq Ft")}>{p.sqft ? p.sqft.toLocaleString() : "—"}</td>
                      <td data-label={t("Client")}>
                        {contact ? (
                          <a href={`#/contacts/${contact.id}`} class="link">{contact.name}</a>
                        ) : (
                          <span style={{ color: "var(--text-soft)" }}>—</span>
                        )}
                      </td>
                      <td data-label={t("Days on Market")}>{dom != null ? `${dom}d` : "—"}</td>
                      <td class="actions" data-label="">
                        <button
                          type="button"
                          class="btn btn-sm btn-ghost"
                          data-edit={p.id}
                          aria-label={t("Edit")}
                          onClick={(e) => { e.stopPropagation(); openPropertyModal(p.id); }}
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

export function PropertyDetailView({ id }) {
  const { t } = useI18n();
  const state = window.App.store.getState();
  const util = window.App.util;
  const derived = window.App.derived;
  const p = state.properties.find((x) => x.id === id);

  useEffect(() => {
    if (!p) return undefined;
    window.App.app.setBreadcrumbs([
      { get label() { return window.App.i18n.t("Properties"); }, route: "/properties" },
      { label: p.address || "(no address)" },
    ]);
    window.App.app.setTopActions(window.App.i18n.html`
      <button class="btn" id="editProp">${window.App.i18n.value(() => window.App.app.icon("edit"))} Edit</button>
      <button class="btn btn-danger" id="delProp">${window.App.i18n.value(() => window.App.app.icon("trash"))} Delete</button>
    `);
    const editBtn = document.getElementById("editProp");
    const delBtn = document.getElementById("delProp");
    const onEdit = () => openPropertyModal(id);
    const onDel = () => openDeletePropertyConfirm(id);
    if (editBtn) editBtn.addEventListener("click", onEdit);
    if (delBtn) delBtn.addEventListener("click", onDel);
    return () => {
      if (editBtn) editBtn.removeEventListener("click", onEdit);
      if (delBtn) delBtn.removeEventListener("click", onDel);
    };
  }, [id, Boolean(p)]);

  if (!p) {
    return (
      <div class="empty">
        <h3>{t("Property not found")}</h3>
        <a href="#/properties" class="btn btn-primary">{t("Back to Properties")}</a>
      </div>
    );
  }

  const contact = p.contactId ? state.contacts.find((c) => c.id === p.contactId) : null;
  const deal = p.dealId ? state.deals.find((d) => d.id === p.dealId) : null;
  const activities = state.activities
    .filter((a) => a.propertyId === id)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const showings = state.showings
    .filter((s) => s.propertyId === id)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const tasks = state.tasks.filter((task) => task.propertyId === id);
  const dom = derived.daysOnMarket(p);
  const cur = state.settings.currency;

  const stats = [
    { label: t("List Price"), value: p.listPrice ? util.formatCurrency(p.listPrice, cur) : "—" },
    { label: t("Offer Price"), value: p.offerPrice ? util.formatCurrency(p.offerPrice, cur) : "—" },
    { label: t("Beds / Baths"), value: p.beds || p.baths ? `${p.beds || "—"} / ${p.baths || "—"}` : "—" },
    { label: t("Sq Ft"), value: p.sqft ? p.sqft.toLocaleString() : "—" },
  ];

  return (
    <div>
      <button type="button" class="back-link" onClick={() => window.App.app.navigate("/properties")}>
        <Icon name="back" /> {t("Properties")}
      </button>

      <div class="detail-grid">
        <div class="col">
          <div class="card">
            <div class="profile-hero">
              <div class="name">{p.address}</div>
              <div class="subline">
                <PropertyStatusBadge status={p.status} />
                {p.mls ? <> <span>·</span> <span>MLS {p.mls}</span></> : null}
                {dom != null ? <> <span>·</span> <span>{t("{0} day{1} on market", dom, dom === 1 ? "" : "s")}</span></> : null}
              </div>
            </div>
            <div class="card-body">
              <div class="stat-row" style={{ margin: 0 }}>
                {stats.map((s) => (
                  <div key={s.label} class="stat-card">
                    <div class="k">{s.label}</div>
                    <div class="v">{s.value}</div>
                  </div>
                ))}
              </div>
              <div class="meta" style={{ marginTop: "20px" }}>
                <div>
                  <div class="k">{t("Listing Date")}</div>
                  <div class="v">{p.listingDate ? util.formatDate(p.listingDate) : <span style={{ color: "var(--text-soft)" }}>—</span>}</div>
                </div>
                <div>
                  <div class="k">{t("Target Close")}</div>
                  <div class="v">{p.targetClose ? util.formatDate(p.targetClose) : <span style={{ color: "var(--text-soft)" }}>—</span>}</div>
                </div>
                <div>
                  <div class="k">URL</div>
                  <div class="v"><SafeUrl raw={p.url} /></div>
                </div>
                <div>
                  <div class="k">{t("Client")}</div>
                  <div class="v">
                    {contact ? (
                      <a href={`#/contacts/${contact.id}`} class="link">{contact.name}</a>
                    ) : <span style={{ color: "var(--text-soft)" }}>—</span>}
                  </div>
                </div>
              </div>
              {p.notes ? (
                <div style={{ marginTop: "18px", paddingTop: "18px", borderTop: "1px solid var(--border)" }}>
                  <div class="k" style={{ fontSize: "var(--font-size-xs)", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 600, marginBottom: "6px" }}>
                    {t("Notes")}
                  </div>
                  <div style={{ whiteSpace: "pre-wrap" }}>{p.notes}</div>
                </div>
              ) : null}
            </div>
          </div>

          {deal ? (
            <Card title={t("Deal")} zeroPadding>
              <div class="item-row clickable" onClick={() => window.App.app.navigate(`/contacts/${deal.contactId}`)}>
                <div class="icon-slot"><Icon name="dollar" /></div>
                <div class="body">
                  <div class="title">{deal.name}</div>
                  <div class="sub">
                    {deal.stage} · {deal.side} side {deal.closeDate ? ` · ${t("Close {0}", util.formatDate(deal.closeDate))}` : ""}
                  </div>
                </div>
                <div class="meta-right">
                  <div style={{ fontWeight: 600, color: "var(--text)" }}>
                    {deal.salePrice ? util.formatCurrency(deal.salePrice, cur) : "—"}
                  </div>
                  <div style={{ fontSize: "var(--font-size-xs)" }}>
                    {t("Net {0}", util.formatCurrency(window.App.commission.netGCI(deal), cur))}
                  </div>
                </div>
              </div>
            </Card>
          ) : null}

          <Card title={t("Showings")} headerRight={<span class="badge badge-neutral">{showings.length}</span>} zeroPadding>
            {showings.length === 0 ? (
              <EmptyState message={t("No showings scheduled for this property.")} />
            ) : (
              showings.map((s) => {
                const c = s.contactId ? state.contacts.find((x) => x.id === s.contactId) : null;
                return (
                  <div key={s.id} class="item-row">
                    <div class="icon-slot"><Icon name="cal" /></div>
                    <div class="body">
                      <div class="title">{c ? c.name : "—"}</div>
                      <div class="sub">{util.formatDate(s.date)} · {s.startTime || ""} · {s.status}</div>
                    </div>
                  </div>
                );
              })
            )}
          </Card>

          <Card title={t("Activity")} headerRight={<span class="badge badge-neutral">{activities.length}</span>} zeroPadding>
            {activities.length === 0 ? (
              <EmptyState message={t("No activity logged for this property.")} />
            ) : (
              activities.slice(0, 10).map((a) => (
                <div key={a.id} class="item-row">
                  <div class="icon-slot"><Icon name="activity" /></div>
                  <div class="body">
                    <div class="title">{a.subject || a.type}</div>
                    <div class="sub">{a.type}{a.notes ? ` · ${util.truncate(a.notes, 80)}` : ""}</div>
                  </div>
                  <div class="meta-right">{a.date ? util.relativeDayLabel(a.date.slice(0, 10)) : "—"}</div>
                </div>
              ))
            )}
          </Card>
        </div>

        <div class="col">
          <Card title={t("Quick Actions")}>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <button
                type="button"
                class="btn btn-primary btn-block"
                id="qAddDealP"
                onClick={() => window.App.pages.deals.openDealModal(null, {
                  contactId: p.contactId,
                  propertyId: id,
                  salePrice: p.listPrice || 0,
                  name: `${contact ? `${contact.name} — ` : ""}${p.address}`,
                })}
              >
                <Icon name="plus" /> {t("Create Deal")}
              </button>
              <button
                type="button"
                class="btn btn-block"
                id="qAddShow"
                onClick={() => window.App.pages.contacts.openShowingModal({ propertyId: id, contactId: p.contactId })}
              >
                <Icon name="plus" /> {t("Schedule Showing")}
              </button>
              <button
                type="button"
                class="btn btn-block"
                id="qAddAct"
                onClick={() => window.App.pages.contacts.openActivityModal({ contactId: p.contactId })}
              >
                <Icon name="plus" /> {t("Log Activity")}
              </button>
              <button
                type="button"
                class="btn btn-block"
                id="qAddTask"
                onClick={() => window.App.pages.contacts.openTaskModal({ contactId: p.contactId, propertyId: id })}
              >
                <Icon name="plus" /> {t("Add Task")}
              </button>
            </div>
          </Card>

          <Card title={t("Tasks")} headerRight={<span class="badge badge-neutral">{tasks.length}</span>} zeroPadding>
            {tasks.length === 0 ? (
              <EmptyState message={t("No tasks linked to this property.")} />
            ) : (
              tasks.map((task) => {
                const done = task.status === "Completed";
                return (
                  <div key={task.id} class="item-row">
                    <div
                      class="icon-slot"
                      style={{
                        background: done ? "var(--success-soft)" : "var(--accent-soft)",
                        color: done ? "var(--success)" : "var(--accent)",
                      }}
                    >
                      <Icon name="check" />
                    </div>
                    <div class="body">
                      <div class="title" style={done ? { textDecoration: "line-through", color: "var(--text-muted)" } : undefined}>
                        {task.title}
                      </div>
                      <div class="sub">
                        {task.priority} · {task.status}{task.dueDate ? ` · ${t("Due {0}", util.formatDate(task.dueDate))}` : ""}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

let listSeq = 0;
let detailSeq = 0;

export async function renderList(container) {
  const seq = ++listSeq;
  const wasConnected = Boolean(container && container.isConnected);
  window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Properties"); } }]);
  window.App.app.setTopActions("");
  mountPage(container, <LoadingState />);
  await window.App.store.ensureLoaded(["properties", "contacts"]);
  if (seq !== listSeq || (wasConnected && !container.isConnected)) return;
  mountPage(container, <PropertiesListView />);
}

export async function renderDetail(container, id) {
  const seq = ++detailSeq;
  const wasConnected = Boolean(container && container.isConnected);
  mountPage(container, <LoadingState />);
  await window.App.store.ensureLoaded(DETAIL_DEPS);
  if (seq !== detailSeq || (wasConnected && !container.isConnected)) return;
  const found = window.App.store.getState().properties.find((x) => x.id === id);
  if (!found) {
    window.App.app.setBreadcrumbs([
      { get label() { return window.App.i18n.t("Properties"); }, route: "/properties" },
      { get label() { return window.App.i18n.t("Not Found"); } },
    ]);
    window.App.app.setTopActions("");
  }
  mountPage(container, <PropertyDetailView id={id} />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.properties = { renderList, renderDetail, openPropertyModal };
