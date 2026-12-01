import { useI18n } from "../hooks/useI18n.js";

/**
 * Route loading spinner matching `App.app.loadingHtml()`.
 */
export function LoadingState({ label }) {
  const { t } = useI18n();
  return (
    <div class="empty-state" role="status" aria-live="polite">
      <div class="empty-title">
        <span class="loading-spinner" aria-hidden="true" />
        {t("Loading")}
        {label ? ` ${label}` : ""}
        {"…"}
      </div>
    </div>
  );
}
