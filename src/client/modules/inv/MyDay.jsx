import { ChartColumn } from "lucide-react";
import { useEffect, useState } from "react";
import {
  countsPath,
  homePath,
  issuesPath,
  receiptsPath,
} from "../../../shared/stores";
import { fullDate } from "../../../shared/longDate";
import { pendingFiles } from "../../platform/device/syncQueue";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Shell } from "../proc/parts";
import { NoStore } from "./NoStore";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
// Receipts that were written without signal wait on this phone.
function useDrafts(actor) {
  const [rows, set] = useState([]);
  useEffect(() => {
    let active = true;
    const read = () =>
      pendingFiles(actor)
        .then((all) => active && set(all.filter((x) => x.grn)))
        .catch(() => {});
    read();
    window.addEventListener("cls-file-queue", read);
    return () => {
      active = false;
      window.removeEventListener("cls-file-queue", read);
    };
  }, [actor]);
  return rows;
}
// The day of the Storekeeper: one list after the other, in the order of work.
export default function MyDay({ actor, go, scope, hasPath }) {
  const t = storesText(actor.language),
    phone = usePhone(),
    [storeId, choose] = useState(""),
    [version, refresh] = useState(0),
    drafts = useDrafts(actor),
    { data, error } = useServerData(
      true,
      "inv/my-day",
      "",
      { projectId: scope || "all", ...(storeId && { storeId }) },
      String(version),
      true,
    ),
    title = t("Stores day");
  useEffect(() => {
    const again = () => refresh((n) => n + 1);
    window.addEventListener("cls-files-synced", again);
    return () => window.removeEventListener("cls-files-synced", again);
  }, []);
  // The figures of Stores stay one tap away: a phone opens on this page.
  const figures = () => go(homePath, "All", "", scope, { tab: "figures" }),
    back = () => (phone ? go("/home") : figures());
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const start = (path, q) => () => go(path, "All", "", data.project, { q }),
    buttons = [
      data.canReceive && hasPath(receiptsPath) && (
        <button
          key="receive"
          type="button"
          className="primary"
          onClick={start(receiptsPath, "expected")}
        >
          {t("Receive")}
        </button>
      ),
      data.canIssue && hasPath(issuesPath) && (
        <button key="issue" type="button" onClick={start(issuesPath, "new")}>
          {t("Issue")}
        </button>
      ),
      data.canCount && hasPath(countsPath) && (
        <button
          key="count"
          type="button"
          onClick={() => go(countsPath, "All", "", data.project)}
        >
          {t("Count")}
        </button>
      ),
    ].filter(Boolean),
    filled = data.sections.filter((x) => x.rows.length);
  return (
    <div className="finMaster procPage storesPage storesDay">
      <PageHeader
        t={t}
        title={title}
        parent={t("Stores")}
        back={back}
        status={fullDate(data.day)}
        primary={<>{buttons}</>}
        phoneAction
        icon={
          <button
            type="button"
            onClick={figures}
            aria-label={t("Figures")}
            title={t("Figures")}
          >
            <ChartColumn size={18} aria-hidden="true" />
          </button>
        }
      />
      {!data.stores.length && <NoStore {...{ scope, go, hasPath, t }} />}
      {data.stores.length > 1 && (
        <select
          className="storesPick"
          aria-label={t("Store")}
          value={storeId}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">{t("All stores")}</option>
          {data.stores.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      )}
      {drafts.length > 0 && (
        <p
          className="panel padBox storesBand"
          data-tone="Waiting"
          role="status"
        >
          {t("Saved on this phone, sends when online")}
          <small>
            {drafts
              .map(
                (d) =>
                  d.grn.body.challanNo ||
                  quantity(d.grn.body.lines?.[0]?.deliveredMilli ?? 0, ""),
              )
              .join(", ")}
          </small>
        </p>
      )}
      {!filled.length && (
        <p className="panel padBox muted">{t("Nothing waits today")}</p>
      )}
      <div className="storesLists">
        {filled.map((x) => (
          <section key={x.key} className="panel" data-section={x.key}>
            <h2>
              {t(x.title)} <span className="muted">{x.rows.length}</span>
            </h2>
            {x.note && <small className="muted">{t(x.note)}</small>}
            {x.rows.map((r) => (
              <button
                key={r.id}
                type="button"
                className="workRow"
                disabled={!r.link}
                onClick={() => {
                  if (r.schedule)
                    go(receiptsPath, "All", "", data.project, {
                      q: "load~" + r.schedule,
                    });
                  else location.hash = r.link;
                }}
              >
                <span>
                  <b>{r.title}</b>
                  <small>{r.detail}</small>
                </span>
                <span className="procFigures">
                  {(r.lateDays > 0 || r.status) && (
                    <span
                      className={
                        "status " + (r.lateDays || r.late ? "Late" : "Waiting")
                      }
                    >
                      {t(
                        r.lateDays > 0
                          ? "Late " +
                              r.lateDays +
                              " day" +
                              (r.lateDays > 1 ? "s" : "")
                          : r.status,
                      )}
                    </span>
                  )}
                  {r.due && <small>{fullDate(r.due)}</small>}
                  {r.days != null && (
                    <span className="status Late">
                      {t("about " + r.days + " days")}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </section>
        ))}
      </div>
      {phone && buttons.length > 0 && (
        <PhoneActionBar t={t}>{buttons}</PhoneActionBar>
      )}
    </div>
  );
}
