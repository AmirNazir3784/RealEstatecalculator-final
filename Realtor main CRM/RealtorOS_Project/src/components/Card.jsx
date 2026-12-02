/**
 * Standard CRM surface card wrapper with optional header and zero-padding body.
 */
export function Card({ title, headerRight, zeroPadding = false, bodyClass = "", className = "", style, children, ...rest }) {
  const cardClass = className ? `card ${className}` : "card";
  const bodyClasses = ["card-body"];
  if (zeroPadding) bodyClasses.push("zero");
  if (bodyClass) bodyClasses.push(bodyClass);

  return (
    <div class={cardClass} style={style} {...rest}>
      {title || headerRight ? (
        <div class="card-header">
          {title ? <div class="card-title">{title}</div> : null}
          {headerRight || null}
        </div>
      ) : null}
      <div class={bodyClasses.join(" ")}>{children}</div>
    </div>
  );
}
