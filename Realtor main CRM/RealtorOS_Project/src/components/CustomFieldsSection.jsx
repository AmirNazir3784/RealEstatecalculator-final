import { useEffect, useRef } from "preact/hooks";

/**
 * Renders `App.customFieldsUI.renderSection(entity, recordId)` inside a
 * Preact-managed container without clobbering sibling inputs on re-renders.
 */
export function CustomFieldsSection({ entity, recordId }) {
  const hostRef = useRef(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || !window.App || !window.App.customFieldsUI) return;
    el.innerHTML = window.App.customFieldsUI.renderSection(entity, recordId || null) || "";
  }, [entity, recordId]);

  return <div ref={hostRef} />;
}
