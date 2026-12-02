/**
 * Single KPI metric card inside a StatRow grid.
 */
export function StatCard({ label, value, sub, valueStyle }) {
  return (
    <div class="stat-card">
      <div class="k">{label}</div>
      <div class="v" style={valueStyle}>{value}</div>
      {sub ? <div class="sub">{sub}</div> : null}
    </div>
  );
}

/**
 * Responsive horizontal KPI strip matching CRM `.stat-row` tokens.
 */
export function StatRow({ items, compact = false, columns = 0 }) {
  const classes = ["stat-row"];
  if (compact) classes.push("stat-row-compact");
  if (columns === 6) classes.push("stat-row-6");
  else if (columns === 5) classes.push("stat-row-5");
  else if (columns === 4) classes.push("stat-row-4");

  return (
    <div class={classes.join(" ")}>
      {items.map((item, idx) => (
        <StatCard
          key={item.key || item.label || idx}
          label={item.label}
          value={item.value}
          sub={item.sub}
          valueStyle={item.valueStyle}
        />
      ))}
    </div>
  );
}
