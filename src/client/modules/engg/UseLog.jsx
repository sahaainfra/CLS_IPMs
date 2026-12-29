import { useState } from "react";
import { FileSpreadsheet, FileText, ListChecks } from "lucide-react";
import { filePath, usesPath } from "../../../shared/engg.js";
import { fullDate, longDateTime } from "../../../shared/longDate";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskTabs, RecordLink } from "../../platform/workdesk/DeskParts";
import { drawingText } from "../../platform/workdesk/DrawingFile";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import "./engg.css";
// Every time a record named a drawing: who, when, which revision, and whether
// the check let it through.
const root = usesPath.slice(1),
  chips = [
    { key: "All", filter: {}, count: "total" },
    { key: "Refused", filter: { result: "REFUSED" }, count: "refused" },
    {
      key: "Superseded since",
      filter: { superseded: "1" },
      count: "superseded",
    },
  ];
function Use({ x, t, all }) {
  const refused = x.result === "REFUSED";
  return (
    <tr data-drawing={x.drawingNo + " " + x.revision}>
      <td>
        {longDateTime(x.usedAt)}
        <small>{x.person}</small>
      </td>
      <td>
        {x.sourceNo ? (
          <RecordLink
            icon={FileText}
            onOpen={x.link ? () => (location.hash = x.link) : null}
          >
            {x.sourceNo}
          </RecordLink>
        ) : (
          <span>{t("A new record, not saved")}</span>
        )}
        <small>
          {[x.sourceName && t(x.sourceName), all && x.projectId]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </td>
      <td>
        <a
          className="enggLink"
          href={"#" + filePath + "?id=" + x.revisionId + "&project=" + x.projectId}
        >
          {x.drawingNo + " Rev " + x.revision}
        </a>
      </td>
      <td>
        <span className="enggState" data-tone={refused ? "bad" : "good"}>
          {t(refused ? "Refused" : "Used")}
        </span>
      </td>
      <td>
        {x.words && <span>{x.words}</span>}
        {x.supersededAt && (
          <strong className="enggLate">
            {t("Superseded on {date} by Rev {revision}", {
              date: fullDate(x.supersededAt),
              revision: x.inForce ?? "—",
            })}
          </strong>
        )}
      </td>
    </tr>
  );
}
export default function UseLog({ actor, go, scope, hasPath }) {
  const t = drawingText(actor.language),
    [chip, choose] = useState("All"),
    [days, period] = useState({ from: "", to: "" }),
    [page, turn] = useState(1),
    [busy, lock] = useState(false),
    [failed, fail] = useState(""),
    query = {
      projectId: scope || "all",
      ...Object.fromEntries(Object.entries(days).filter(([, v]) => v)),
      ...chips.find((x) => x.key === chip).filter,
    },
    { data: d, error } = useServerData(
      true,
      root,
      "",
      { ...query, page: String(page) },
      "",
      true,
    ),
    pages = d ? Math.max(1, Math.ceil(d.page.total / d.page.size)) : 1;
  const pick = (change) => {
    turn(1);
    change();
  };
  async function excel() {
    lock(true);
    fail("");
    try {
      const { blob } = await paperFile(root, { ...query, format: "xlsx" });
      saveBlob(blob, "drawing-use-log.xlsx");
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="enggPage">
      <PageHeader
        title={t("Drawing use log")}
        parent={t("Drawings")}
        t={t}
        glyph={<ListChecks />}
        back={() =>
          go(hasPath("/engg/home") ? "/engg/home" : "/home", "All", "", scope)
        }
        primary={
          <button
            type="button"
            className="deskAction"
            disabled={busy || !d?.rows.length}
            onClick={excel}
          >
            <FileSpreadsheet size={16} aria-hidden="true" />
            {t("Excel")}
          </button>
        }
      />
      <div className="enggTools">
        <DeskTabs label={t("Show")}>
          {chips.map(({ key, count }) => (
            <button
              key={key}
              type="button"
              aria-pressed={chip === key}
              onClick={() => pick(() => choose(key))}
            >
              {t(key)}
              {d ? " " + d.counts[count] : ""}
            </button>
          ))}
        </DeskTabs>
        <div className="enggDays">
          {["from", "to"].map((key) => (
            <label key={key}>
              {t(key === "from" ? "From" : "To")}
              <input
                type="date"
                value={days[key]}
                onChange={(e) =>
                  pick(() => period({ ...days, [key]: e.target.value }))
                }
              />
            </label>
          ))}
        </div>
      </div>
      {failed && <p role="alert">{failed}</p>}
      {!d ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <section className="enggCard">
          {!d.rows.length ? (
            <p className="enggWords" role="status">
              {t("No drawing was named in these records.")}
            </p>
          ) : (
            <table className="enggTable enggLog">
              <thead>
                <tr>
                  {["Time", "Record", "Drawing", "Result", "Reason"].map((k) => (
                    <th key={k}>{t(k)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.rows.map((x) => (
                  <Use key={x.id} {...{ x, t }} all={d.projects.length > 1} />
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
      {pages > 1 && (
        <nav className="enggPages" aria-label={t("Page {page} of {pages}", { page, pages })}>
          <button type="button" disabled={page < 2} onClick={() => turn(page - 1)}>
            {t("Previous")}
          </button>
          <span>{t("Page {page} of {pages}", { page, pages })}</span>
          <button
            type="button"
            disabled={page >= pages}
            onClick={() => turn(page + 1)}
          >
            {t("Next")}
          </button>
        </nav>
      )}
    </div>
  );
}
