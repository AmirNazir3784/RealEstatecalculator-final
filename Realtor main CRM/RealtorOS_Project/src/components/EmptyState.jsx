/**
 * Empty state block matching CRM `.empty` and `.empty-state` tokens.
 *
 * Simple-design pattern (DESIGN.md §5): icon, plain title, one-line
 * explanation, an optional dashed EXAMPLE card showing what a filled-in
 * item looks like, and one primary action button. `example` is rendered
 * inside the dashed card; `exampleLabel` is its small caption (pass a
 * translated string, e.g. t("Example")). `action` (or children) is the
 * button row — keep it to one primary button where possible.
 */
export function EmptyState({ message, title, description, icon, example, exampleLabel, action, children }) {
  const act = action ?? children;
  return (
    <div class="empty simple-empty" style={{ padding: "var(--empty-padding)" }}>
      {icon ? <div class="empty-icon simple-empty-icon">{icon}</div> : null}
      {title ? <h3>{title}</h3> : null}
      {message || description ? <p>{message || description}</p> : null}
      {example ? (
        <div class="simple-empty-example" aria-hidden="true">
          {exampleLabel ? <span class="simple-empty-example-label">{exampleLabel}</span> : null}
          <div class="simple-empty-example-body">{example}</div>
        </div>
      ) : null}
      {act ? <div class="simple-empty-action">{act}</div> : null}
    </div>
  );
}
