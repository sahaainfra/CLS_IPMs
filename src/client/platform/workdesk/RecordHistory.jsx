import { useState } from "react";
import { words } from "../../modules/files/labels";
import { displayTime } from "../../modules/workflow/labels";
import { useFiles } from "../files/upload";
import "./recordFiles.css";
export function RecordHistory({ entityType, entityId, language = "en" }) {
  const record = new URLSearchParams({ entityType, entityId }),
    [at, open] = useState({ record: "", page: 1 }),
    number = at.record === String(record) ? at.page : 1,
    turn = (page) => open({ record: String(record), page });
  const {
    data,
    error,
    reload,
    page: shown,
  } = useFiles("audit/record?" + record + "&page=" + number);
  const t = words(language);
  if (error) return <button onClick={reload}>{t("retry")}</button>;
  if (!data) return <p role="status">{t("loading")}</p>;
  return (
    <section className="proofs">
      {!data.length && <p>{t("noHistory")}</p>}
      {data.map((row) => (
        <article className="panel padBox" key={row.id}>
          <small>
            {row.by} · {displayTime(row.at, language)}
          </small>
          <h3>{t(row.action === "remove" ? "removed" : row.action)}</h3>
          {row.after?.name ?? row.after?.reason}
          <details>
            <summary>{t("details")}</summary>
            {["before", "after"].map(
              (k) =>
                row[k] && (
                  <div key={k}>
                    <b>{t(k)}</b>
                    <pre>{JSON.stringify(row[k], null, 2)}</pre>
                  </div>
                ),
            )}
          </details>
        </article>
      ))}
      {(number > 1 || shown?.hasMore) && (
        <div className="chips">
          {number > 1 && (
            <button onClick={() => turn(number - 1)}>{t("previous")}</button>
          )}
          {shown?.hasMore && (
            <button onClick={() => turn(number + 1)}>{t("more")}</button>
          )}
        </div>
      )}
    </section>
  );
}
