/**
 * Standard CRM page heading with optional description and right-aligned actions.
 */
export function PageHeader({ title, description, actions }) {
  return (
    <div class="page-header">
      <div>
        <div class="page-title">{title}</div>
        {description ? <div class="page-desc">{description}</div> : null}
      </div>
      {actions ? <div class="page-actions">{actions}</div> : null}
    </div>
  );
}
