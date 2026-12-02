/**
 * Standard CRM page heading with optional description and right-aligned actions.
 */
export function PageHeader({ title, description, subtitle, actions, children }) {
  const desc = description ?? subtitle;
  const act = actions ?? children;
  return (
    <div class="page-header">
      <div>
        <div class="page-title">{title}</div>
        {desc ? <div class="page-desc">{desc}</div> : null}
      </div>
      {act ? <div class="page-actions">{act}</div> : null}
    </div>
  );
}
