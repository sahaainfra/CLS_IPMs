import { useState } from "react";
import { cash } from "../../../shared/rupees";
import { fullDate, longDateTime } from "../../../shared/longDate";
import { useFiles } from "../../platform/files/upload";
import { quantity, storesText } from "./words";
const acts = {
  create: "Made",
  update: "Changed",
  submit: "Sent for approval",
  approve: "Approved",
  return: "Sent back",
  resubmit: "Sent again",
  withdraw: "Withdrawn",
  reject: "Rejected",
  attach: "Photo added",
  remove: "Removed",
  print: "Printed",
  download: "Downloaded",
  sign: "Signed",
  "not agreed": "Not agreed",
  acknowledge: "Acknowledged",
  dispute: "Disputed",
  accept: "Accepted",
  "change asked": "Change requested",
};
// Keys of the record itself say nothing to a reader.
const silent =
  /^(id|company_id|project_id|created_.*|updated_.*|deleted_at|version|position|context|event|doc_type|maker_.*|amount|source|.*_id|.*_json|.*_by|.*_key)$/;
const words = (key) => {
  const text = key.replace(/_(milli|paise|at|on)$/, "").replaceAll("_", " ");
  return text[0].toUpperCase() + text.slice(1);
};
function shown(key, v, t) {
  if (v === null || v === undefined || v === "") return "—";
  if (key.endsWith("_paise")) return cash(v);
  if (key.endsWith("_milli")) return quantity(v, "").trim();
  if (key.endsWith("_at")) return longDateTime(v);
  if (typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v)) return fullDate(v);
  if (["state", "status", "kind"].includes(key))
    return t(
      String(v)[0] + String(v).slice(1).toLowerCase().replaceAll("_", " "),
    );
  return typeof v === "object" ? null : String(v);
}
const same = (a, b) => (a ?? "") === (b ?? "");
function changes(row, t) {
  const before = row.before ?? {},
    after = row.after ?? {};
  return Object.keys(after)
    .filter((k) => !silent.test(k) && !same(before[k], after[k]))
    .map((k) => ({
      key: k,
      label: t(words(k)),
      was: row.before && shown(k, before[k], t),
      now: shown(k, after[k], t),
    }))
    .filter((c) => c.now !== null);
}
const isLine = (row) =>
  /_lines$|_items$|_adjustments$|^inv_issues$/.test(row.entityType);
// The lines that one save wrote stand together. A change that nobody can read
// is not told.
function gathered(rows, t) {
  const list = [];
  for (const row of rows) {
    const fields = changes(row, t),
      last = list.at(-1);
    if (row.action === "update" && !fields.length && !row.after?.event)
      continue;
    if (
      isLine(row) &&
      last &&
      isLine(last.row) &&
      last.row.by === row.by &&
      last.row.action === row.action &&
      Math.abs(Date.parse(last.row.at) - Date.parse(row.at)) < 3000
    )
      last.sets.push(fields);
    else list.push({ row, sets: [fields] });
  }
  return list;
}
// The audit trail of one paper with its lines, its approval and its prints: the
// newest first.
export function PaperHistory({
  entityType,
  entityId,
  language,
  text = storesText,
}) {
  const t = text(language),
    [page, turn] = useState(1),
    {
      data,
      error,
      reload,
      page: at,
    } = useFiles(
      "audit/record?" +
        new URLSearchParams({ entityType, entityId, page: String(page) }),
    );
  if (error)
    return (
      <p role="alert">
        {t("The history did not load")}{" "}
        <button type="button" onClick={reload}>
          {t("Try again")}
        </button>
      </p>
    );
  if (!data) return <p role="status">{t("Loading")}</p>;
  return (
    <>
      <ol className="storesHistory">
        {gathered(data, t).map(({ row, sets }) => {
          const fields = sets[0],
            remark = row.after?.event?.remark ?? row.after?.event?.comment;
          return (
            <li key={row.id}>
              <b>
                {t(acts[row.action] ?? words(row.action))}
                {isLine(row) &&
                  " · " +
                    t("Item line") +
                    (sets.length > 1 ? " × " + sets.length : "")}
                {row.after?.cycle > 1 &&
                  " · " + t("Cycle") + " " + row.after.cycle}
              </b>
              <small>
                {[
                  row.by,
                  row.designation && t(row.designation),
                  longDateTime(row.at),
                  row.channel && t(row.channel === "PHONE" ? "Phone" : "Web"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              {row.after?.event?.by && row.after.event.by !== row.by && (
                <small>
                  {t("By")} {row.after.event.by}
                </small>
              )}
              {remark && <blockquote>{remark}</blockquote>}
              {fields.length > 0 && (
                <details
                  open={!!row.before && sets.length === 1 && fields.length < 4}
                >
                  <summary>
                    {row.before ? t("What changed") : t("Details")}
                  </summary>
                  {sets.map((set, n) => (
                    <dl key={n}>
                      {set.map((f) => (
                        <div key={f.key}>
                          <dt>{f.label}</dt>
                          <dd>
                            {f.was !== null && f.was !== undefined && (
                              <>
                                <del>{f.was}</del> →{" "}
                              </>
                            )}
                            {f.now}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ))}
                </details>
              )}
            </li>
          );
        })}
      </ol>
      {!data.length && <p className="muted">{t("No history yet")}</p>}
      {(page > 1 || at?.hasMore) && (
        <div className="chips">
          {page > 1 && (
            <button type="button" onClick={() => turn(page - 1)}>
              {t("Newer")}
            </button>
          )}
          {at?.hasMore && (
            <button type="button" onClick={() => turn(page + 1)}>
              {t("Older")}
            </button>
          )}
        </div>
      )}
    </>
  );
}
