/**
 * Form field wrapper matching CRM `.form-field` / `.has-error` styling.
 */
export function FormField({ label, htmlFor, required = false, full = false, error = "", help = "", children }) {
  const classes = ["form-field"];
  if (full) classes.push("full");
  if (error) classes.push("has-error");

  return (
    <div class={classes.join(" ")}>
      {label ? (
        <label for={htmlFor}>
          {label}
          {required ? <> <span class="req">*</span></> : null}
        </label>
      ) : null}
      {children}
      {help ? <div class="form-help">{help}</div> : null}
      {error ? <div class="err">{error}</div> : null}
    </div>
  );
}
