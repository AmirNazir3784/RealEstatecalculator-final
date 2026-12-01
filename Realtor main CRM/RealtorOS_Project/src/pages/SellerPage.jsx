import { mountPage } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, EmptyState, Icon, LoadingState, PageHeader, StatRow } from "../components/index.js";
import {
  RoleDealsCard,
  WorkspaceFollowUpsCard,
  WorkspaceShowingsCard,
  WorkspaceTasksCard,
} from "../components/RoleWorkspaceCards.jsx";

const DEPS = ["contacts", "deals", "properties", "showings", "tasks"];

function ActiveSellersCard({ sellers }) {
  const { t } = useI18n();

  return (
    <Card
      title={t("Active Sellers")}
      headerRight={<span class="badge badge-neutral">{sellers.length}</span>}
      zeroPadding
    >
      {sellers.length === 0 ? (
        <EmptyState message={t("No active sellers. Add one to get started.")} />
      ) : (
        sellers.slice(0, 10).map((c) => {
          const initials = (c.name || "?").split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
          return (
            <div
              key={c.id}
              class="item-row clickable"
              onClick={() => window.App.app.navigate(`/contacts/${c.id}`)}
            >
              <div class="icon-slot">{initials}</div>
              <div class="body">
                <div class="title">{c.name}</div>
                <div class="sub">
                  {c.stage} · {c.temperature}
                  {c.preferredArea ? ` · ${c.preferredArea}` : ""}
                </div>
              </div>
            </div>
          );
        })
      )}
    </Card>
  );
}

function ActiveListingsCard({ listings, contacts, currency }) {
  const { t } = useI18n();
  const util = window.App.util;
  const derived = window.App.derived;

  return (
    <Card
      title={t("Active Listings")}
      headerRight={<span class="badge badge-neutral">{listings.length}</span>}
      zeroPadding
    >
      {listings.length === 0 ? (
        <EmptyState message={t("No active listings.")} />
      ) : (
        listings.slice(0, 10).map((p) => {
          const c = p.contactId ? contacts.find((x) => x.id === p.contactId) : null;
          const dom = derived.daysOnMarket(p);
          return (
            <div
              key={p.id}
              class="item-row clickable"
              onClick={() => window.App.app.navigate(`/properties/${p.id}`)}
            >
              <div class="icon-slot"><Icon name="home" /></div>
              <div class="body">
                <div class="title">{p.address}</div>
                <div class="sub">
                  {p.status}
                  {c ? ` · ${c.name}` : ""}
                  {dom != null ? ` · ${t("{0}d on market", dom)}` : ""}
                </div>
              </div>
              <div class="meta-right">
                <div style={{ fontWeight: 600, color: "var(--text)" }}>
                  {p.listPrice ? util.formatCurrency(p.listPrice, currency) : "—"}
                </div>
              </div>
            </div>
          );
        })
      )}
    </Card>
  );
}

export function SellerView() {
  const { t } = useI18n();
  const s = window.App.store.getState();
  const util = window.App.util;
  const derived = window.App.derived;
  const cur = s.settings.currency;

  const sellers = s.contacts.filter((c) => c.role === "Seller");
  const activeSellers = sellers.filter((c) => !["Past Client", "Lost"].includes(c.stage));
  const hotSellers = activeSellers.filter((c) => c.temperature === "Hot");

  const sellerDeals = s.deals.filter((d) => d.side === "Seller");
  const activeSellerDeals = sellerDeals.filter((d) => !derived.isTerminalStage(s, d.stage));

  const sellerContactIds = new Set(sellers.map((c) => c.id));
  const listings = s.properties.filter(
    (p) => sellerContactIds.has(p.contactId) && ["Active", "Under Contract", "Coming Soon"].includes(p.status),
  );

  const today = util.todayISO();
  const in14 = util.addDaysISO(today, 14);
  const listingPropertyIds = new Set(listings.map((p) => p.id));
  const upcomingShowings = s.showings
    .filter((sh) => sh.date && sh.date >= today && sh.date <= in14 && sh.status === "Scheduled" && listingPropertyIds.has(sh.propertyId))
    .sort((a, b) => a.date.localeCompare(b.date));

  const in7 = util.addDaysISO(today, 7);
  const followUps = activeSellers
    .filter((c) => c.nextFollowUp && c.nextFollowUp <= in7)
    .sort((a, b) => a.nextFollowUp.localeCompare(b.nextFollowUp));

  const sellerDealIds = new Set(sellerDeals.map((d) => d.id));
  const sellerTasks = s.tasks
    .filter((task) => (task.contactId && sellerContactIds.has(task.contactId)) || (task.dealId && sellerDealIds.has(task.dealId)))
    .filter((task) => task.status !== "Completed");

  const listingsValue = listings.reduce((total, p) => total + util.num(p.listPrice), 0);
  const expectedNet = activeSellerDeals.reduce((total, d) => total + window.App.commission.netGCI(d), 0);

  const kpis = [
    { label: t("Active Sellers"), value: activeSellers.length, sub: t("{0} hot · {1} total", hotSellers.length, sellers.length) },
    { label: t("Active Listings"), value: listings.length, sub: t("{0} total value", util.formatCompact(listingsValue, cur)) },
    { label: t("Active Seller Deals"), value: activeSellerDeals.length, sub: t("of {0} total", sellerDeals.length) },
    { label: t("Expected Net (Sellers)"), value: util.formatCompact(expectedNet, cur), sub: t("across active seller deals") },
  ];

  return (
    <div>
      <PageHeader
        title={t("Seller Workspace")}
        description={t("Every seller, active listing, and seller-side transaction — in one view.")}
        actions={(
          <>
            <button type="button" class="btn" id="swAddContact" onClick={() => window.App.pages.contacts.openContactModal(null)}>
              <Icon name="plus" /> {t("Add Seller")}
            </button>
            <button type="button" class="btn" id="swAddListing" onClick={() => window.App.pages.properties.openPropertyModal(null)}>
              <Icon name="plus" /> {t("Add Listing")}
            </button>
            <button type="button" class="btn btn-primary" id="swAddShowing" onClick={() => window.App.pages.contacts.openShowingModal({})}>
              <Icon name="plus" /> {t("Schedule Showing")}
            </button>
          </>
        )}
      />

      <StatRow items={kpis} />

      <div class="detail-grid">
        <div class="col">
          <ActiveSellersCard sellers={activeSellers} />
          <RoleDealsCard
            title={t("Active Seller Deals")}
            emptyMessage={t("No active seller deals right now.")}
            deals={activeSellerDeals}
            properties={s.properties}
            currency={cur}
          />
          <ActiveListingsCard listings={listings} contacts={s.contacts} currency={cur} />
        </div>
        <div class="col">
          <WorkspaceShowingsCard
            title={t("Upcoming Open Houses / Showings (14 days)")}
            emptyMessage={t("No upcoming showings on your listings.")}
            showings={upcomingShowings}
            contacts={s.contacts}
            properties={s.properties}
            subPrefix={t("with")}
          />
          <WorkspaceFollowUpsCard contacts={followUps} today={today} />
          <WorkspaceTasksCard title={t("Open Seller Tasks")} tasks={sellerTasks} today={today} />
        </div>
      </div>
    </div>
  );
}

let renderSeq = 0;

export async function render(container) {
  const seq = ++renderSeq;
  const wasConnected = Boolean(container && container.isConnected);
  window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Seller Workspace"); } }]);
  window.App.app.setTopActions("");
  mountPage(container, <LoadingState />);
  await window.App.store.ensureLoaded(DEPS);
  if (seq !== renderSeq || (wasConnected && !container.isConnected)) return;
  mountPage(container, <SellerView />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.seller = { render };
