import { useState } from "react";
import { ArrowRightLeft } from "lucide-react";
import { useRevisionRead, historyPath } from "../../modules/revisions/api";
import { money, words } from "../../modules/revisions/labels";
import "./revisions.css";
export function RevisionCompare({
  entityType,
  entityKey,
  revisions = undefined,
  language = "en",
}) {
  const { data, error, reload } = useRevisionRead(
    revisions ? null : historyPath(entityType, entityKey),
  );
  const rows = revisions ?? data,
    t = words(language);
  if (error) return <button onClick={reload}>{t("retry")}</button>;
  if (!rows) return <p>{t("loading")}</p>;
  if (rows.length < 2) return null;
  return (
    <ComparePair
      key={rows.map((r) => r.id).join()}
      rows={rows}
      language={language}
    />
  );
}
function ComparePair({ rows, language }) {
  const [a, setA] = useState(rows[0].parentRevisionId ?? rows[1].id),
    [b, setB] = useState(rows[0].id);
  const { data, error, reload } = useRevisionRead(
    "revisions/compare?" + new URLSearchParams({ a, b }),
  );
  const t = words(language),
    format = (value) => money(value, language);
  const fields = [
    ["oldAmount", "old"],
    ["newAmount", "new"],
    ["difference", "diff"],
  ];
  function selector(name, id, change, other) {
    return (
      <label>
        {t(name)}
        <select value={id} onChange={(e) => change(Number(e.target.value))}>
          {rows.map((r) => (
            <option key={r.id} value={r.id} disabled={r.id === other}>
              {t("rev")} {r.revNo}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function cell(line, field, label) {
    return (
      <td key={field} data-label={t(label)}>
        {field === "difference" && line[field] > 0 ? "+" : ""}
        {format(line[field])}
      </td>
    );
  }
  function display(key, value) {
    if (value == null) return "—";
    if (key === "amount") return format(value);
    return typeof value === "object" ? JSON.stringify(value) : String(value);
  }
  return (
    <section className="revCompare panel padBox">
      <h2>{t("compare")}</h2>
      <div className="revPick">
        {selector("from", a, setA, b)}
        <button
          aria-label={t("from") + " ⇄ " + t("to")}
          onClick={() => {
            setA(b);
            setB(a);
          }}
        >
          <ArrowRightLeft size={18} />
        </button>
        {selector("to", b, setB, a)}
      </div>
      {error ? (
        <button onClick={reload}>{t("retry")}</button>
      ) : !data ? (
        <p role="status">{t("loading")}</p>
      ) : (
        <>
          {!!data.summary.length && (
            <div className="revSummary">
              <strong>{t("summary")}</strong>
              {data.summary.map((s) => (
                <div key={s.key}>
                  <span>{t(s.key)}</span>
                  <b>
                    {display(s.key, s.old)} → {display(s.key, s.new)}
                  </b>
                </div>
              ))}
            </div>
          )}
          {!data.lines.length ? (
            <p>{t("same")}</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>{t("line")}</th>
                  {fields.map(([key, label]) => (
                    <th key={key}>{t(label)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.lines.map((line) => (
                  <tr key={line.lineKey}>
                    <th scope="row">
                      <b>{line.lineKey}</b> <span>{t(line.changeKind)}</span>
                      <small>{line.new?.name ?? line.old?.name}</small>
                      {line.old &&
                        line.new &&
                        Object.keys({ ...line.old, ...line.new })
                          .filter(
                            (k) =>
                              k !== "amount" &&
                              JSON.stringify(line.old[k]) !==
                                JSON.stringify(line.new[k]),
                          )
                          .map((k) => (
                            <small key={k}>
                              {t(k)} · {display(k, line.old[k])} →{" "}
                              {display(k, line.new[k])}
                            </small>
                          ))}
                    </th>
                    {fields.map(([key, label]) => cell(line, key, label))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{t("total")}</th>
                  {fields.map(([key, label]) => cell(data.totals, key, label))}
                </tr>
              </tfoot>
            </table>
          )}
        </>
      )}
    </section>
  );
}
