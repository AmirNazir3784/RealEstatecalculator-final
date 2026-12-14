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

function ActiveBuyersCard({ buyers, currency }) {
  const { t } = useI18n();
  const util = window.App.util;

  return (
    <Card
      title={t("Active Buyers")}
      headerRight={<span class="badge badge-neutral">{buyers.length}</span>}
      zeroPadding
    >
      {buyers.length === 0 ? (
        <EmptyState message={t("No active buyers. Add one to get started.")} />
      ) : (
        buyers.slice(0, 10).map((c) => {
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
              <div class="meta-right">
                {c.budget ? (
                  <>
                    <div style={{ fontWeight: 600, color: "var(--text)" }}>{util.formatCompact(c.budget, currency)}</div>
                    <div style={{ fontSize: "var(--font-size-xs)" }}>{t("budget")}</div>
                  </>
                ) : null}
              </div>
            </div>
          );
        })
      )}
    </Card>
  );
}

function BuyerPropertiesCard({ properties, contacts, currency }) {
  const { t } = useI18n();
  const util = window.App.util;

  return (
    <Card
      title={t("Buyer Interest Properties")}
      headerRight={<span class="badge badge-neutral">{properties.length}</span>}
      zeroPadding
    >
      {properties.length === 0 ? (
        <EmptyState message={t("No buyer-interest properties tracked.")} />
      ) : (
        properties.slice(0, 10).map((p) => {
          const c = p.contactId ? contacts.find((x) => x.id === p.contactId) : null;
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
                  {c ? ` · ${t("for {0}", c.name)}` : ""}
                  {p.beds ? ` · ${p.beds}bd${p.baths ? `/${p.baths}ba` : ""}` : p.baths ? ` · ${p.baths}ba` : ""}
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

export function BuyerView() {
  const { t } = useI18n();
  const s = window.App.store.getState();
  const util = window.App.util;
  const derived = window.App.derived;
  const cur = s.settings.currency;

  const buyers = s.contacts.filter((c) => c.role === "Buyer" || c.role === "Investor");
  const activeBuyers = buyers.filter((c) => !["Past Client", "Lost"].includes(c.stage));
  const hotBuyers = activeBuyers.filter((c) => c.temperature === "Hot");

  const buyerDeals = s.deals.filter((d) => d.side === "Buyer");
  const activeBuyerDeals = buyerDeals.filter((d) => !derived.isTerminalStage(s, d.stage));

  const buyerContactIds = new Set(buyers.map((c) => c.id));
  const buyerProperties = s.properties.filter((p) => buyerContactIds.has(p.contactId) && p.status !== "Sold");

  const today = util.todayISO();
  const in14 = util.addDaysISO(today, 14);
  const upcomingShowings = s.showings
    .filter((sh) => sh.date && sh.date >= today && sh.date <= in14 && sh.status === "Scheduled" && buyerContactIds.has(sh.contactId))
    .sort((a, b) => a.date.localeCompare(b.date));

  const in7 = util.addDaysISO(today, 7);
  const followUps = activeBuyers
    .filter((c) => c.nextFollowUp && c.nextFollowUp <= in7)
    .sort((a, b) => a.nextFollowUp.localeCompare(b.nextFollowUp));

  const buyerDealIds = new Set(buyerDeals.map((d) => d.id));
  const buyerTasks = s.tasks
    .filter((task) => (task.contactId && buyerContactIds.has(task.contactId)) || (task.dealId && buyerDealIds.has(task.dealId)))
    .filter((task) => task.status !== "Completed");

  const totalBuyerPipeline = activeBuyerDeals.reduce((total, d) => total + util.num(d.salePrice), 0);
  const expectedNet = activeBuyerDeals.reduce((total, d) => total + window.App.commission.netGCI(d), 0);

  const kpis = [
    { label: t("Active Buyers"), value: activeBuyers.length, sub: t("{0} hot · {1} total", hotBuyers.length, buyers.length) },
    { label: t("Active Buyer Deals"), value: activeBuyerDeals.length, sub: t("of {0} total", buyerDeals.length) },
    { label: t("Buyer Pipeline Value"), value: util.formatCompact(totalBuyerPipeline, cur), sub: util.formatCurrency(totalBuyerPipeline, cur) },
    { label: t("Expected Net (Buyers)"), value: util.formatCompact(expectedNet, cur), sub: t("across active buyer deals") },
  ];

  return (
    <div>
      <PageHeader
        title={t("Buyer Workspace")}
        description={t("Every buyer, every active buyer-side deal, and everything on your plate for buyers this week — in one view.")}
        actions={(
          <>
            <button type="button" class="btn" id="bwAddContact" onClick={() => window.App.pages.contacts.openContactModal(null)}>
              <Icon name="plus" /> {t("Add Buyer")}
            </button>
            <button type="button" class="btn" id="bwAddProperty" onClick={() => window.App.pages.properties.openPropertyModal(null)}>
              <Icon name="plus" /> {t("Add Property")}
            </button>
            <button type="button" class="btn btn-primary" id="bwAddShowing" onClick={() => window.App.pages.contacts.openShowingModal({})}>
              <Icon name="plus" /> {t("Schedule Showing")}
            </button>
          </>
        )}
      />

      <StatRow items={kpis} />

      <div class="detail-grid">
        <div class="col">
          <ActiveBuyersCard buyers={activeBuyers} currency={cur} />
          <RoleDealsCard
            title={t("Active Buyer Deals")}
            emptyMessage={t("No active buyer deals right now.")}
            deals={activeBuyerDeals}
            properties={s.properties}
            currency={cur}
          />
          <BuyerPropertiesCard properties={buyerProperties} contacts={s.contacts} currency={cur} />
        </div>
        <div class="col">
          <WorkspaceShowingsCard
            title={t("Upcoming Showings (14 days)")}
            emptyMessage={t("No upcoming showings.")}
            showings={upcomingShowings}
            contacts={s.contacts}
            properties={s.properties}
          />
          <WorkspaceFollowUpsCard contacts={followUps} today={today} />
          <WorkspaceTasksCard title={t("Open Buyer Tasks")} tasks={buyerTasks} today={today} />
        </div>
      </div>
    </div>
  );
}

let renderSeq = 0;

export async function render(container) {
  const seq = ++renderSeq;
  const wasConnected = Boolean(container && container.isConnected);
  window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Buyer Workspace"); } }]);
  window.App.app.setTopActions("");
  mountPage(container, <LoadingState />);
  await window.App.store.ensureLoaded(DEPS);
  if (seq !== renderSeq || (wasConnected && !container.isConnected)) return;
  mountPage(container, <BuyerView />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.buyer = { render };
