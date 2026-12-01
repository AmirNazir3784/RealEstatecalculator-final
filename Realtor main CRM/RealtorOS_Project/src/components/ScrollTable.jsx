import { EmptyState } from "./EmptyState.jsx";

/**
 * Horizontally scrollable, responsive CRM data table (`table-wrap-scroll`).
 * Each column accepts `{ key, label, width, align, className, title, render }`.
 */
export function ScrollTable({
  columns,
  rows,
  rowKey,
  onRowClick,
  emptyMessage = "No records yet.",
  compact = true,
}) {
  if (!rows || rows.length === 0) {
    return <EmptyState message={emptyMessage} />;
  }

  const tableClass = compact ? "tbl tbl-responsive tbl-compact" : "tbl tbl-responsive";
  const hasWidths = columns.some((c) => c.width);

  return (
    <div class="table-wrap table-wrap-scroll">
      <table class={tableClass}>
        {hasWidths ? (
          <colgroup>
            {columns.map((col, idx) => (
              <col key={col.key || idx} style={col.width ? { width: col.width } : undefined} />
            ))}
          </colgroup>
        ) : null}
        <thead>
          <tr>
            {columns.map((col, idx) => (
              <th key={col.key || idx} class={col.align === "right" ? "num" : undefined}>
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rIdx) => {
            const id = typeof rowKey === "function" ? rowKey(row, rIdx) : (row.id ?? rIdx);
            const clickable = typeof onRowClick === "function";
            return (
              <tr
                key={id}
                class={clickable ? "clickable" : undefined}
                data-row-id={row.id || undefined}
                onClick={clickable ? () => onRowClick(row) : undefined}
              >
                {columns.map((col, cIdx) => {
                  const content = col.render ? col.render(row) : row[col.key];
                  const cellClasses = [];
                  if (col.className) cellClasses.push(col.className);
                  if (col.align === "right") cellClasses.push("num");
                  const titleText = typeof col.title === "function" ? col.title(row) : undefined;
                  return (
                    <td
                      key={col.key || cIdx}
                      data-label={col.label}
                      class={cellClasses.length ? cellClasses.join(" ") : undefined}
                      style={col.cellStyle ? col.cellStyle(row) : undefined}
                      title={titleText}
                    >
                      {content}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
