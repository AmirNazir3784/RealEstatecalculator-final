/**
 * Read workspace role & visibility checks directly from `App.workspace`.
 */
export function usePermissions() {
  const ws = (typeof window !== "undefined" && window.App && window.App.workspace) || null;
  return {
    can: (key) => (ws && typeof ws.can === "function" ? Boolean(ws.can(key)) : true),
    canView: (area) => (ws && typeof ws.canView === "function" ? Boolean(ws.canView(area)) : true),
    commissionFiguresHidden: () => Boolean(
      ws && typeof ws.commissionFiguresHidden === "function" && ws.commissionFiguresHidden(),
    ),
    currentRole: () => (ws && typeof ws.currentRole === "function" ? ws.currentRole() : null),
  };
}
