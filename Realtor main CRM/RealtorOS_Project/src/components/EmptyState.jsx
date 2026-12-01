/**
 * Empty state block matching CRM `.empty` and `.empty-state` tokens.
 */
export function EmptyState({ message, action }) {
  return (
    <div class="empty" style={{ padding: "var(--empty-padding)" }}>
      <p>{message}</p>
      {action || null}
    </div>
  );
}
