import { words as fileWords } from "../../modules/files/labels";
import { RevisionBadge } from "./RevisionBadge";
import { words, money } from "../../modules/revisions/labels";
import { displayTime } from "../../modules/workflow/labels";
import { historyPath, useRevisionRead } from "../../modules/revisions/api";
export function RevisionHistory({
  entityType,
  entityKey,
  revisions = undefined,
  language = "en",
  onFiles = undefined,
  onProtocol = undefined,
  people = false,
  format = (paise) => money(paise, language),
}) {
  const t = words(language);
  const { data, error, reload } = useRevisionRead(
    revisions ? null : historyPath(entityType, entityKey),
  );
  const rows = revisions ?? data;
  if (error) return <button onClick={reload}>{t("retry")}</button>;
  if (!rows) return <p role="status">{t("loading")}</p>;
  return (
    <section className="revHistory panel padBox">
      <h2>{t("history")}</h2>
      {!rows.length && <p>{t("empty")}</p>}
      <ol>
        {rows.map((r) => (
          <li key={r.id}>
            <div className="heading">
              <RevisionBadge revision={r} language={language} people={people} />
              <strong>{format(r.summary.amount)}</strong>
            </div>
            <div className="revCaption">
              <b>{t(r.reasonType)}</b> ·{" "}
              {displayTime(r.approvedAt ?? r.createdAt, language)}
            </div>
            <div className="revReason">
              {r.revNo === 0 ? t("Baseline") : r.reason}
            </div>
            <div className="heading">
              {!!r.approvers.length && (
                <p>
                  {t("approvers")} · {r.approvers.map((a) => a.by).join(", ")}
                </p>
              )}
              {onFiles && (
                <button onClick={() => onFiles(r)}>
                  {fileWords(language)("files")}
                </button>
              )}
              {r.workflowInstanceId && onProtocol && (
                <button className="revLink" onClick={() => onProtocol(r)}>
                  {t("protocol")}
                </button>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
