import { useEffect, useState } from "preact/hooks";
import { mountPage } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { usePermissions } from "../hooks/usePermissions.js";
import { Card, EmptyState, Icon, LoadingState, PageHeader, ScrollTable, StatRow } from "../components/index.js";

const DEPS = ["deals", "contacts", "properties", "teamMembers"];

function MonthlyCommissionChart({ trend, currency }) {
  const { t } = useI18n();
  const util = window.App.util;

  if (!trend || trend.length === 0) {
    return <EmptyState message={t("No closings yet.")} />;
  }

  const max = Math.max(1, ...trend.map((item) => item.amount));
  const W = 640;
  const H = 200;
  const padL = 46;
  const padR = 12;
  const padB = 30;
  const padT = 12;
  const chartW = W - padL - padR;
  const chartH = H - padB - padT;
  const step = chartW / trend.length;
  const barW = step * 0.6;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ratio * max);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      height={H}
      role="img"
      aria-label={t("Monthly commission trend for last 12 months")}
    >
      {ticks.map((tick, idx) => {
        const y = padT + chartH - (tick / max) * chartH;
        return (
          <g key={`tick-${idx}`}>
            <line
              x1={padL}
              x2={W - padR}
              y1={y}
              y2={y}
              stroke="var(--chart-grid)"
              stroke-width="1"
            />
            <text
              x={padL - 6}
              y={y + 3}
              text-anchor="end"
              font-size="10"
              fill="var(--chart-axis)"
            >
              {util.formatCompact(tick, currency)}
            </text>
          </g>
        );
      })}
      {trend.map((item, i) => {
        const x = padL + step * i + (step - barW) / 2;
        const h = item.amount > 0 ? (item.amount / max) * chartH : 0;
        const y = padT + chartH - h;
        const fill = i === trend.length - 1 ? "var(--chart-series)" : "var(--chart-series-muted)";
        const unit = item.count === 1 ? "deal" : "deals";
        return (
          <g key={item.key || i}>
            <rect x={x} y={y} width={barW} height={h} fill={fill} rx="3">
              <title>
                {`${item.label}: ${util.formatCurrency(item.amount, currency)} (${item.count} ${unit})`}
              </title>
            </rect>
            <text
              x={x + barW / 2}
              y={H - 12}
              text-anchor="middle"
              font-size="10"
              fill="var(--chart-axis)"
            >
              {item.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function PipelineStageList({ stages, currency }) {
  const { t } = useI18n();
  const util = window.App.util;

  if (!stages || stages.length === 0) {
    return <EmptyState message={t("No pipeline stages configured.")} />;
  }

  return (
    <div>
      {stages.map((stage, idx) => (
        <div class="item-row" key={stage.stageName || idx}>
          <div
            class="icon-slot"
            style={{ background: `${stage.color}20`, color: stage.color }}
          >
            {stage.count}
          </div>
          <div class="body">
            <div class="title">{stage.stageName}</div>
            <div class="sub">
              {t("{0} in deals · Net {1}", util.formatCompact(stage.totalValue, currency), util.formatCompact(stage.expectedNetCommission, currency))}
            </div>
          </div>
          <div class="meta-right">
            <div style={{ fontWeight: 600, color: "var(--text)" }}>
              {util.formatCompact(stage.weightedCommission, currency)}
            </div>
            <div style={{ fontSize: "var(--font-size-xs)" }}>{t("weighted")}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function UpcomingClosingsList({ closings, currency }) {
  const { t } = useI18n();
  const util = window.App.util;

  if (!closings || !closings.rows || closings.rows.length === 0) {
    return <EmptyState message={t("No closings scheduled in the next 30 days.")} />;
  }

  return (
    <div>
      {closings.rows.map((row) => (
        <div
          key={row.dealId}
          class="item-row clickable"
          onClick={() => window.App.app.navigate(`/pipeline/${row.dealId}`)}
        >
          <div class="icon-slot">
            <Icon name="cal" size="16" />
          </div>
          <div class="body">
            <div class="title">{row.dealName}</div>
            <div class="sub">
              {row.contactName}
              {row.propertyAddress ? ` · ${row.propertyAddress}` : ""}
            </div>
          </div>
          <div class="meta-right">
            <div style={{ fontWeight: 600, color: "var(--text)" }}>
              {util.formatDate(row.closeDate, "short")}
            </div>
            <div style={{ fontSize: "var(--font-size-xs)" }}>
              {t("Net {0}", util.formatCurrency(row.expectedNet, currency))}
            </div>
          </div>
        </div>
      ))}
      <div
        style={{
          padding: "12px 16px",
          borderTop: "1px solid var(--border)",
          background: "var(--surface-sunk)",
          fontSize: "var(--font-size-sm)",
          fontWeight: 600,
          color: "var(--text)",
          display: "flex",
          justifyContent: "space-between",
        }}
      >
        <span>{t("Total expected net:")}</span>
        <span>{util.formatCurrency(closings.totalExpectedNet, currency)}</span>
      </div>
    </div>
  );
}

function HiddenCommissionNotice() {
  const { t } = useI18n();
  return (
    <div>
      <PageHeader title={t("Commission")} />
      <div class="release-callout">
        <strong>{t("Commission figures are hidden for your current view.")}</strong>
        <br />
        {t("You're viewing as Staff. Switch back to full access in Settings → Team → Working as to see commission numbers. This only changes what's shown on this screen — the underlying data is never deleted or restricted.")}
      </div>
      <button
        type="button"
        class="btn"
        id="commissionHiddenSettingsBtn"
        style={{ marginTop: "12px" }}
        onClick={() => window.App.app.navigate("/settings/team-access")}
      >
        {t("Open Team & Access")}
      </button>
    </div>
  );
}

export function CommissionView() {
  const { t } = useI18n();
  const { commissionFiguresHidden } = usePermissions();
  const [, setSyncTick] = useState(0);

  useEffect(() => {
    const store = window.App && window.App.store;
    if (!store || typeof store.onSyncStateChange !== "function") return;
    const unsub = store.onSyncStateChange((info) => {
      if (info && info.status === "synced") setSyncTick((n) => n + 1);
    });
    return typeof unsub === "function" ? unsub : undefined;
  }, []);

  if (commissionFiguresHidden()) {
    return <HiddenCommissionNotice />;
  }

  const state = window.App.store.getState();
  const cur = state.settings.currency;
  const util = window.App.util;
  const derived = window.App.derived;
  const comm = window.App.commission;

  const glance = derived.businessAtAGlance(state);
  const overview = derived.commissionOverview(state);
  const pipe = derived.pipelineSummary(state);
  const closings = derived.upcomingClosings(state, 10);

  const sortedDeals = state.deals
    .slice()
    .sort((a, b) => {
      const aTerm = derived.isTerminalStage(state, a.stage);
      const bTerm = derived.isTerminalStage(state, b.stage);
      if (aTerm !== bTerm) return aTerm ? 1 : -1;
      return comm.netGCI(b) - comm.netGCI(a);
    });

  const stageColorByName = new Map(
    (state.settings.pipelineStages || []).map((st) => [st.name, st.color || "#94A3B8"]),
  );

  const kpis = [
    {
      key: "expected",
      label: t("Expected Net (Active)"),
      value: util.formatCompact(overview.expectedCommission, cur),
      sub: util.formatCurrency(overview.expectedCommission, cur),
    },
    {
      key: "weighted",
      label: t("Weighted Pipeline"),
      value: util.formatCompact(glance.expectedWeightedCommission, cur),
      sub: t("probability-adjusted"),
    },
    {
      key: "pending",
      label: t("Pending (Under Contract)"),
      value: util.formatCompact(overview.pendingCommission, cur),
      sub: util.formatCurrency(overview.pendingCommission, cur),
    },
    {
      key: "ytd",
      label: t("YTD Net Commission"),
      value: util.formatCompact(overview.ytdNetCommission, cur),
      sub: t("closed this year"),
    },
    {
      key: "received",
      label: t("Received (Closed)"),
      value: util.formatCompact(overview.receivedCommission, cur),
      sub: t("Based on closed deals"),
    },
    {
      key: "pipeline",
      label: t("Active Pipeline Value"),
      value: util.formatCompact(glance.activePipelineValue, cur),
      sub: util.formatCurrency(glance.activePipelineValue, cur),
    },
  ];

  const dealColumns = [
    {
      key: "name",
      label: t("Deal"),
      width: "22%",
      className: "primary-cell",
      title: (d) => d.name,
      render: (d) => d.name,
    },
    {
      key: "stage",
      label: t("Stage"),
      width: "16%",
      render: (d) => {
        const color = stageColorByName.get(d.stage) || "#94A3B8";
        return (
          <span class="stage-pill">
            <span class="stage-dot" style={{ background: color }} />
            {d.stage}
          </span>
        );
      },
    },
    {
      key: "salePrice",
      label: t("Sale Price"),
      width: "13%",
      align: "right",
      render: (d) => (d.salePrice ? util.formatCurrency(d.salePrice, cur) : "—"),
    },
    {
      key: "rate",
      label: t("Rate"),
      width: "8%",
      align: "right",
      render: (d) => (d.commissionRate ? `${d.commissionRate}%` : "—"),
    },
    {
      key: "gross",
      label: t("Gross GCI"),
      width: "14%",
      align: "right",
      render: (d) => util.formatCurrency(comm.grossGCI(d), cur),
    },
    {
      key: "net",
      label: t("Net GCI"),
      width: "14%",
      align: "right",
      cellStyle: () => ({ fontWeight: 600 }),
      render: (d) => util.formatCurrency(comm.netGCI(d), cur),
    },
    {
      key: "weighted",
      label: t("Weighted"),
      width: "13%",
      align: "right",
      render: (d) => util.formatCurrency(comm.weightedGCI(d), cur),
    },
  ];

  return (
    <div>
      <PageHeader
        title={t("Commission")}
        description={t("Real-time commission math across every deal — expected, pending, received. Every number is calculated live from your deals.")}
      />

      <StatRow items={kpis} compact columns={6} />

      <div class="detail-grid">
        <div class="col">
          <Card title={t("Monthly Net Commission — Last 12 Months")}>
            <MonthlyCommissionChart trend={overview.monthlyTrend} currency={cur} />
          </Card>

          <Card>
            <div style={{ fontSize: "var(--font-size-xs)", color: "var(--text-muted)", lineHeight: 1.5 }}>
              {t("These calculations are estimates based on your deal inputs. They are not tax, legal, brokerage, or financial advice.")}
            </div>
          </Card>
        </div>

        <div class="col">
          <Card title={t("Pipeline by Stage")} zeroPadding bodyClass="comm-side-scroll">
            <PipelineStageList stages={pipe} currency={cur} />
          </Card>

          <Card title={t("Upcoming Closings (30 days)")} zeroPadding bodyClass="comm-side-scroll">
            <UpcomingClosingsList closings={closings} currency={cur} />
          </Card>
        </div>
      </div>

      <Card id="dealsCommissionTable" style={{ marginTop: "20px" }} title={t("All Deals — Commission")} zeroPadding>
        <ScrollTable
          columns={dealColumns}
          rows={sortedDeals}
          rowKey={(d) => d.id}
          emptyMessage={t("No deals yet.")}
          onRowClick={(d) => window.App.app.navigate(`/pipeline/${d.id}`)}
        />
      </Card>
    </div>
  );
}

let renderSeq = 0;

export async function render(container) {
  const seq = ++renderSeq;
  const wasConnected = Boolean(container && container.isConnected);
  window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Commission"); } }]);
  window.App.app.setTopActions("");
  mountPage(container, <LoadingState />);
  await window.App.store.ensureLoaded(DEPS);
  if (seq !== renderSeq || (wasConnected && !container.isConnected)) return;
  mountPage(container, <CommissionView />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.commission = { render };
