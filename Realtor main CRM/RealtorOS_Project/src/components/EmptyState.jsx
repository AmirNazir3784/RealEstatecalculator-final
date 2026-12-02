/**
 * Empty state block matching CRM `.empty` and `.empty-state` tokens.
 */
export function EmptyState({ message, title, description, action, children }) {
  const act = action ?? children;
  return (
    <div class="empty" style={{ padding: "var(--empty-padding)" }}>
      {title ? <h3>{title}</h3> : null}
      {message || description ? <p>{message || description}</p> : null}
      {act || null}
    </div>
  );
}
