import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { changeType, fieldLabels, showValue } from "../../../shared/finance";
import { SimilarCodes } from "./CostCodes";
import { fullDate } from "./words";
// Old and new value of every field of a change request.
export function ChangedFields({ changes, t, open = false }) {
  if (!changes.length) return null;
  // Finance sees the same list of similar codes as the maker.
  const fresh = open
    ? changes.filter(
        (c) =>
          ["COST_CODE", "COST_HEAD"].includes(c.kind) &&
          c.field === "name" &&
          !c.old,
      )
    : [];
  return (
    <>
      <details className="finChanges" open={changes.length < 9}>
        <summary>
          {t("Change requested")} · {changes.length}
        </summary>
        <dl>
          {changes.map((c) => (
            <div key={c.key + c.field}>
              <dt>
                {c.key} · {t(fieldLabels[c.field] ?? c.field)}
              </dt>
              <dd>
                {t(showValue(c.old, c.field))} →{" "}
                <b>{t(showValue(c.new, c.field))}</b>
              </dd>
            </div>
          ))}
        </dl>
      </details>
      {fresh.map((c) => (
        <SimilarCodes key={c.key} name={c.new} except={c.key} t={t} />
      ))}
    </>
  );
}
const fieldsOf = (c) =>
  c.items.flatMap((i) =>
    i.changes.map((x) => ({ key: i.key, kind: i.kind, ...x })),
  );
// The requests that made or changed one record. An open one shows its approval.
export function RecordChanges({ rows, t, language, reload }) {
  if (!rows?.length) return null;
  const open = rows.find((c) => ["SUBMITTED", "RETURNED"].includes(c.state));
  return (
    <section className="panel padBox stack finHistory">
      <h2>{t("Changes")}</h2>
      {open && (
        <>
          <p>
            <b>{open.reference}</b> · {t(open.title)}
          </p>
          <p>{open.reason}</p>
          <ChangedFields changes={fieldsOf(open)} t={t} open />
          <ApprovalProtocol
            docType={changeType}
            docId={open.id}
            language={language}
            onChange={reload}
          />
        </>
      )}
      {rows
        .filter((c) => c !== open)
        .map((c) => (
          <details key={c.id}>
            <summary>
              {c.reference} · {t(c.label)} · {fullDate(c.updatedAt)}
            </summary>
            <p>
              <b>{t(c.title)}</b>
            </p>
            <p>
              {t("Maker")} · {c.maker} · {c.reason}
            </p>
            <ChangedFields changes={fieldsOf(c)} t={t} />
          </details>
        ))}
    </section>
  );
}
