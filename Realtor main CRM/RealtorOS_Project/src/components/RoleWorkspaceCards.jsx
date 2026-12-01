import { Card, EmptyState, Icon } from "./index.js";
import { useI18n } from "../hooks/useI18n.js";

/**
 * Shared deal summary card used by both Buyer and Seller workspaces.
 */
export function RoleDealsCard({ title, emptyMessage, deals, properties, currency }) {
  const { t } = useI18n();
  const util = window.App.util;
  const comm = window.App.commission;

  return (
    <Card
      title={title}
      headerRight={<span class="badge badge-neutral">{deals.length}</span>}
      zeroPadding
    >
      {deals.length === 0 ? (
        <EmptyState message={emptyMessage} />
      ) : (
        deals.map((d) => {
          const prop = d.propertyId ? properties.find((x) => x.id === d.propertyId) : null;
          const net = comm.netGCI(d);
          return (
            <div
              key={d.id}
              class="item-row clickable"
              onClick={() => window.App.app.navigate(`/contacts/${d.contactId}`)}
            >
              <div class="icon-slot"><Icon name="dollar" /></div>
              <div class="body">
                <div class="title">{d.name}</div>
                <div class="sub">
                  {d.stage}
                  {prop ? ` · ${prop.address}` : ""}
                  {d.closeDate ? ` · ${t("Close {0}", util.formatDate(d.closeDate))}` : ""}
                </div>
              </div>
              <div class="meta-right">
                <div style={{ fontWeight: 600, color: "var(--text)" }}>
                  {util.formatCurrency(d.salePrice, currency)}
                </div>
                <div style={{ fontSize: "var(--font-size-xs)" }}>
                  {t("Net {0}", util.formatCurrency(net, currency))}
                </div>
              </div>
            </div>
          );
        })
      )}
    </Card>
  );
}

/**
 * Shared 14-day upcoming showings card for Buyer and Seller workspaces.
 */
export function WorkspaceShowingsCard({ title, emptyMessage, showings, contacts, properties, subPrefix = "" }) {
  const util = window.App.util;

  return (
    <Card
      title={title}
      headerRight={<span class="badge badge-neutral">{showings.length}</span>}
      zeroPadding
    >
      {showings.length === 0 ? (
        <EmptyState message={emptyMessage} />
      ) : (
        showings.map((sh) => {
          const contact = sh.contactId ? contacts.find((x) => x.id === sh.contactId) : null;
          const prop = sh.propertyId ? properties.find((x) => x.id === sh.propertyId) : null;
          const contactLabel = contact ? (subPrefix ? `${subPrefix} ${contact.name}` : contact.name) : "";
          return (
            <div key={sh.id} class="item-row">
              <div class="icon-slot"><Icon name="cal" /></div>
              <div class="body">
                <div class="title">{prop ? prop.address : "—"}</div>
                <div class="sub">
                  {contactLabel}
                  {sh.startTime ? ` · ${sh.startTime}` : ""}
                </div>
              </div>
              <div class="meta-right">{util.relativeDayLabel(sh.date)}</div>
            </div>
          );
        })
      )}
    </Card>
  );
}

/**
 * Shared 7-day follow-up contacts card for Buyer and Seller workspaces.
 */
export function WorkspaceFollowUpsCard({ contacts, today }) {
  const { t } = useI18n();
  const util = window.App.util;

  return (
    <Card
      title={t("Follow-ups (next 7 days)")}
      headerRight={<span class="badge badge-neutral">{contacts.length}</span>}
      zeroPadding
    >
      {contacts.length === 0 ? (
        <EmptyState message={t("Nothing due this week.")} />
      ) : (
        contacts.map((c) => {
          const overdue = c.nextFollowUp < today;
          return (
            <div
              key={c.id}
              class="item-row clickable"
              onClick={() => window.App.app.navigate(`/contacts/${c.id}`)}
            >
              <div
                class="icon-slot"
                style={{
                  background: overdue ? "var(--danger-soft)" : "var(--warning-soft)",
                  color: overdue ? "var(--danger)" : "var(--warning)",
                }}
              >
                <Icon name="users" />
              </div>
              <div class="body">
                <div class="title">{c.name}</div>
                <div class="sub">{c.stage}</div>
              </div>
              <div class="meta-right">
                {overdue ? (
                  <span class="badge badge-overdue">{t("Overdue")}</span>
                ) : (
                  util.relativeDayLabel(c.nextFollowUp)
                )}
              </div>
            </div>
          );
        })
      )}
    </Card>
  );
}

/**
 * Shared open tasks card for Buyer and Seller workspaces.
 */
export function WorkspaceTasksCard({ title, tasks, today }) {
  const { t } = useI18n();
  const util = window.App.util;
  const sorted = tasks.slice().sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));

  return (
    <Card
      title={title}
      headerRight={<span class="badge badge-neutral">{tasks.length}</span>}
      zeroPadding
    >
      {sorted.length === 0 ? (
        <EmptyState message={t("You're clear.")} />
      ) : (
        sorted.slice(0, 10).map((task) => {
          const overdue = task.dueDate && task.dueDate < today;
          return (
            <div key={task.id} class="item-row">
              <div
                class="icon-slot"
                style={{
                  background: overdue ? "var(--danger-soft)" : "var(--accent-soft)",
                  color: overdue ? "var(--danger)" : "var(--accent)",
                }}
              >
                <Icon name="check" />
              </div>
              <div class="body">
                <div class="title">{task.title}</div>
                <div class="sub">{task.priority} · {task.status}</div>
              </div>
              <div class="meta-right">{task.dueDate ? util.relativeDayLabel(task.dueDate) : "—"}</div>
            </div>
          );
        })
      )}
    </Card>
  );
}
