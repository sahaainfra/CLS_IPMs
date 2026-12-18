export function ApiState({ error, t = (key) => key }) {
  if (!error) return null;
  const labels = {
    forbidden: "No permission",
    missing: "Not found",
    conflict: "This record changed. Refresh and try again.",
    invalid: "Check the highlighted fields.",
  };
  return <p role="alert">{t(labels[error.state] || "Service unavailable")}</p>;
}
export function FieldError({ error, name, t = (key) => key }) {
  const message = error?.fields?.[name];
  return message ? (
    <small role="alert" id={name + "-error"}>
      {t(message)}
    </small>
  ) : null;
}
