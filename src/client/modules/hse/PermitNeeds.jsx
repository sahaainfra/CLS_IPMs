// The permits that the next days need, day by day and site by site, with what is asked for
// already; and the work whose hazards nobody has approved yet.
import { useState } from "react";
import { CalendarDays, ClipboardCheck, ShieldAlert } from "lucide-react";
import { permitCodes } from "../../../shared/hse";
import { needsPath } from "../../../shared/hseRisk";
import { hsePageBuilt } from "../../../shared/hsePages";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { shortDay } from "../site/deskParts";
import { Wait } from "./workerParts";
import { hseText } from "./words";
import "./hseRisk.css";
const later = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
const weekday = (day, lang) =>
  new Date(day + "T00:00:00Z").toLocaleDateString({ te: "te-IN", hi: "hi-IN" }[lang] ?? "en-GB", { weekday: "long", timeZone: "UTC" });
export const whyWords = (why, t) =>
  ({ HIRA: why.value, HEIGHT: t("Height") + " " + why.value, DEPTH: t("Depth") + " " + why.value, MACHINE: t("Crane") + " " + why.value })[why.by];
export const NeedWord = ({ x, t }) => (
  <span className="siteState" data-tone={x.state === "ACTIVE" || x.state === "SCHEDULED" ? "good" : ["NONE", "REFUSED", "SUSPENDED"].includes(x.state) ? "bad" : undefined} data-need={x.state}>
    {x.permit && x.permit.reference + " · "}
    {t(x.word)}
  </span>
);
// Where a permit is asked for. The page comes with ERP-118; until then there is no button.
export const askPath = "/hse/permits";
export const askFor = (go, x) => go(askPath, "All", "", x.projectId, { q: ["new", x.kind === "ITEM" ? "w" : x.kind === "ACTIVITY" ? "a" : "m", x.id, x.type, x.day].map(encodeURIComponent).join("~") });
export const canAskHere = (x) => hsePageBuilt(askPath) && (!x.permit || x.state === "REFUSED");
function Need({ x, many, ask, t }) {
  return (
    <li className="hseRow riskNeed" data-need-row={`${x.reference}|${x.type}`}>
      <span>
        <small>{[many && x.projectId, x.reference, x.location].filter(Boolean).join(" · ")}</small>
        <b>{x.kind === "MACHINE" ? t(x.title) : x.title}</b>
        <small>
          {x.type} · {t(permitCodes[x.type])} · {whyWords(x.why, t)}
          {x.highRisk && !x.jsa && x.kind !== "MACHINE" && " · " + t("JSA missing")}
        </small>
      </span>
      <span className="riskEnd">
        <NeedWord x={x} t={t} />
        {ask && canAskHere(x) && (
          <button type="button" onClick={ask}>
            {t("Request permit")}
          </button>
        )}
      </span>
    </li>
  );
}
export default function PermitNeeds({ actor, go, scope }) {
  const t = hseText(actor.language),
    [days, show] = useState(3),
    [first, begin] = useState(""),
    { data, error } = useServerData(true, needsPath.slice(1), "", { projectId: scope || "all", ...(first && { from: first, to: later(first, days - 1) }) }, "", true),
    many = data?.projects.length > 1,
    dates = [...new Set(data?.rows.map((x) => x.day))];
  return (
    <div className="sitePage hseRisk">
      <PageHeader title={t("Permits needed")} parent={t("Safety")} glyph={<CalendarDays />} t={t} back={() => go("/home", "All", "", scope)} />
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        <>
          <div className="kitToolbar riskNeedTools">
            <p>
              {fullDate(data.from)} – {fullDate(data.to)}
            </p>
            <select
              aria-label={t("Days")}
              value={days}
              onChange={(e) => {
                show(Number(e.target.value));
                begin(data.from);
              }}
            >
              {[3, 7, 14].map((n) => (
                <option key={n} value={n}>
                  {n} {t("days")}
                </option>
              ))}
            </select>
          </div>
          <section className="siteCard riskSites">
            {data.projects.map((p) => (
              <p key={p.code} data-site={p.code}>
                <b>{p.name}</b>
                <span>
                  {p.needed} {t("permits needed")} ·{" "}
                  <span data-tone={p.open ? "bad" : "good"}>
                    {p.open} {t("not yet requested")}
                  </span>
                </span>
              </p>
            ))}
          </section>
          <div className="siteList siteScroll">
            {!dates.length && (
              <p className="siteCard siteNote" role="status">
                {t("No work of these days needs a permit")}
              </p>
            )}
            {dates.map((day) => {
              const rows = data.rows.filter((x) => x.day === day);
              return (
                <section key={day} className="siteCard" data-day={day}>
                  <DeskSection title={`${shortDay(day)}, ${weekday(day, actor.language)}`} icon={ClipboardCheck} count={rows.length}>
                    <ul className="siteRows">
                      {rows.map((x) => (
                        <Need
                          key={x.id + x.type}
                          {...{ x, many, t }}
                          ask={data.projects.find((p) => p.code === x.projectId).canAsk ? () => askFor(go, x) : null}
                        />
                      ))}
                    </ul>
                  </DeskSection>
                </section>
              );
            })}
            {data.missing.length > 0 && (
              <section className="siteCard" data-missing={data.missing.length}>
                <DeskSection title={t("HIRA missing")} icon={ShieldAlert} count={data.missing.length}>
                  <p className="siteNote">{t("Nobody has approved the hazards of this work. It gets no permit.")}</p>
                  <ul className="siteRows">
                    {data.missing.map((x) => (
                      <li key={x.id} className="hseRow">
                        <span>
                          <small>{[many && x.projectId, x.reference, x.wbsCode].filter(Boolean).join(" · ")}</small>
                          <b>{x.title}</b>
                        </span>
                        <span>{shortDay(x.day)}</span>
                      </li>
                    ))}
                  </ul>
                </DeskSection>
              </section>
            )}
          </div>
        </>
      )}
    </div>
  );
}
