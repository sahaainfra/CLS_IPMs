// The board of the permits, site by site: active, waiting, ending soon, over and not
// closed, refused; and the work that stands still for want of a permit.
import { useEffect, useState } from "react";
import { Building2, CalendarDays, LayoutDashboard, ShieldAlert, TriangleAlert } from "lucide-react";
import { permitCodes } from "../../../shared/hse";
import { boardColumns, boardPath, permitsPath, requestOf, requestPath } from "../../../shared/hsePermits";
import { fullDate } from "../../../shared/longDate";
import { deskPath } from "../../../shared/siteDesk";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { figure } from "./checkParts";
import { leftWords, PermitWord, spanWords } from "./permitParts";
import { LogRows } from "./Permits";
import { hour, Wait } from "./workerParts";
import { hseText } from "./words";
import "./hseRisk.css";
import "./hsePermits.css";
const tones = { ending: "warn", open: "bad", refused: "bad" };
export default function PermitBoard({ actor, go, scope }) {
  const t = hseText(actor.language),
    [day, show] = useState(""),
    [version, bump] = useState(0),
    { data, error } = useServerData(true, "hse/permits/board", "", { projectId: scope || "all", ...(day && { date: day }) }, String(version), true);
  // The board stays open on a wall: it reads itself anew every minute.
  useEffect(() => {
    const clock = setInterval(() => bump((n) => n + 1), 60000);
    return () => clearInterval(clock);
  }, []);
  const open = (x) => go(permitsPath, "All", x.id, x.projectId);
  return (
    <div className="sitePage hseRisk hsePermits" data-path={boardPath}>
      <PageHeader title={t("Permit board")} parent={t("Permits to work")} glyph={<LayoutDashboard />} t={t} back={() => go(permitsPath, "All", "", scope)} />
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        <div className="siteScroll siteList">
          <div className="kitToolbar riskNeedTools">
            <p>
              <CalendarDays size={15} aria-hidden="true" /> {fullDate(data.day)}
              {data.day === data.today && ", " + hour(data.now)}
            </p>
            <input type="date" aria-label={t("Day")} value={day || data.day} onChange={(e) => show(e.target.value)} />
          </div>
          {data.sites.some((s) => s.held.length) && (
            <section className="siteCard permitHeld" data-held={data.sites.reduce((n, s) => n + s.held.length, 0)}>
              <DeskSection title={t("Work held for a permit")} icon={TriangleAlert} count={data.sites.reduce((n, s) => n + s.held.length, 0)}>
                <ul className="siteRows">
                  {data.sites.flatMap((s) =>
                    s.held.map((w) => (
                      <li key={w.id} className="hseRow" data-held-item={w.reference}>
                        <span>
                          <small>{[data.sites.length > 1 && s.name, w.reference, w.location].filter(Boolean).join(" · ")}</small>
                          <b>{w.title}</b>
                          <small className="siteGap">
                            {t("Held: no active permit")}: {w.missing.map((code) => t(permitCodes[code])).join(", ")}
                          </small>
                          {w.permit && (
                            <small>
                              {w.permit.reference} · {t(w.permit.stateWord)}
                              {w.permit.waitingWith.length > 0 && ` · ${w.permit.waitingWith.join(", ")}`}
                            </small>
                          )}
                        </span>
                        <span className="permitButtons">
                          {w.permit ? (
                            <button type="button" onClick={() => go(permitsPath, "All", w.permit.id, s.code)}>
                              {t("Open permit")}
                            </button>
                          ) : s.canAsk ? (
                            <button type="button" className="primary" onClick={() => go(requestPath, "All", "", s.code, { q: requestOf("w", w.id, w.missing[0]) })}>
                              {t("Request permit")}
                            </button>
                          ) : (
                            <button type="button" onClick={() => go(deskPath, "All", w.id, s.code)}>
                              {t("Open")}
                            </button>
                          )}
                        </span>
                      </li>
                    )),
                  )}
                </ul>
              </DeskSection>
            </section>
          )}
          {data.sites.map((s) => (
            <section key={s.code} className="siteCard" data-site={s.code}>
              <DeskSection
                title={s.name}
                icon={Building2}
                count={Object.values(s.columns).reduce((n, list) => n + list.length, 0)}
                summary={s.heldMilli ? `${t("Labour held for a permit")}: ${figure(s.heldMilli)} ${t("man-days")}` : null}
              >
                <div className="permitColumns">
                  {Object.entries(boardColumns).map(([k, label]) => (
                    <div key={k} data-column={k} data-count={s.columns[k].length}>
                      <h3>
                        {t(label)} <span>{s.columns[k].length}</span>
                      </h3>
                      {s.columns[k].map((x) => (
                        <button key={x.id} type="button" className="workRow permitCard" data-tone={tones[k]} data-permit={x.reference} onClick={() => open(x)}>
                          <b>
                            {x.reference} · {x.type}
                          </b>
                          <span>{x.location}</span>
                          <small>
                            {spanWords(x.from, x.to, data.today)}
                            {x.minutesLeft !== null && ` · ${leftWords(x.minutesLeft, t)} ${t("left")}`}
                          </small>
                          {["waiting", "open"].includes(k) && <PermitWord x={x} t={t} />}
                          {x.waitingWith.length > 0 && <small>{x.waitingWith.join(", ")}</small>}
                        </button>
                      ))}
                      {!s.columns[k].length && <p>—</p>}
                    </div>
                  ))}
                </div>
              </DeskSection>
            </section>
          ))}
          <section className="siteCard" data-refusals={data.sites.reduce((n, s) => n + s.refusals.length, 0)}>
            <DeskSection title={t("Refused by the gates on this day")} icon={ShieldAlert} count={data.sites.reduce((n, s) => n + s.refusals.length, 0)}>
              {!data.sites.some((s) => s.refusals.length) && <p className="siteNote">{t("Nothing was refused")}</p>}
              <LogRows rows={data.sites.flatMap((s) => s.refusals)} t={t} />
            </DeskSection>
          </section>
        </div>
      )}
    </div>
  );
}
