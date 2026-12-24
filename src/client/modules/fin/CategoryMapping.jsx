// Item Master categories that no mapping covers yet.
export function NotMapped({ data, t, open }) {
  // On a phone the cost code column stands outside the screen.
  const wrong = data.rows.filter((r) => r.warning);
  return (
    <>
      {wrong.map((r) => (
        <p className="panel padBox finWarning" key={r.category}>
          <b>{t(r.name)}</b> · {warningWords(r, t)}
        </p>
      ))}
      {!!data.unmapped.length && (
        <section className="panel padBox finUnmapped">
          <h2>
            {t("Not mapped")} · {data.unmapped.length}
          </h2>
          <ul>
            {data.unmapped.map((c) => (
              <li key={c.code}>
                <span>
                  <b>
                    {c.code} · {c.name}
                  </b>{" "}
                  · {t("Items")} {c.items.toLocaleString("en-IN")}
                </span>
                <span className="status Late">{t("Not mapped")}</span>
                {data.canPropose && (
                  <button
                    aria-label={t("Map") + " " + c.name}
                    onClick={() => open(c.code)}
                  >
                    {t("Map")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
export const warningWords = (r, t) =>
  t(r.warning.text) +
  ": " +
  r.costCode +
  " → " +
  r.warning.costCodeAccount +
  " · " +
  t("Expense account") +
  " " +
  r.warning.expenseAccount;
export function MappingExtras({ row, t }) {
  return (
    <>
      {row.warning && (
        <p className="panel padBox finWarning" role="note">
          {warningWords(row, t)}
        </p>
      )}
      <section className="panel padBox">
        <h2>{t("Use for the budget mapping")}</h2>
        {row.moves.length ? (
          <dl className="facts">
            {row.moves.map((m) => (
              <div key={m.project}>
                <dt>{m.name}</dt>
                <dd>
                  {m.lines} {t(m.lines === 1 ? "line moves" : "lines move")}{" "}
                  {t("to")} {row.costCode}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="muted">{t("No budget line moves by this mapping")}</p>
        )}
      </section>
    </>
  );
}
