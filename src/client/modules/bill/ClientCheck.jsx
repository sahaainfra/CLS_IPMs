// What the staff of the client measured again in a month: each entry with the checks of
// every level, and the share that is checked against the share of the contract.
import { useEffect, useState } from "react";
import { CheckCheck, Percent } from "lucide-react";
import { measurePath } from "../../../shared/bill";
import { allLevels, checkPath, shareWords } from "../../../shared/billBook";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { shortDay, SiteQueue } from "../site/deskParts";
import { useLargePhoto } from "../qa/rfiParts";
import { BookTabs, CheckForm, CheckLine, money, Month, much } from "./bookParts";
import { bookText } from "./bookWords";
const percent = (bp) => (bp / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 }) + " %";
export default function ClientCheck({ actor, go, route, scope }) {
  const t = bookText(actor.language),
    project = scope && scope !== "all" ? scope : "",
    period = /^\d{4}-\d{2}$/.test(route.q ?? "")
      ? route.q
      : new Date(Date.now() + 19800000).toISOString().slice(0, 7),
    [version, bump] = useState(0),
    refresh = () => bump((n) => n + 1),
    [row, record] = useState(null),
    [told, tell] = useState(""),
    { look, large } = useLargePhoto(t),
    { data, error } = useServerData(!!project, "bill/client-checks", "", { projectId: project, period }, String(version), true);
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  return (
    <div className="sitePage bookPage">
      <PageHeader
        title={t("Client check")}
        parent={t("Client measurement book")}
        glyph={<CheckCheck />}
        t={t}
        back={() => go(measurePath, "All", "", scope, { q: period })}
      />
      <SiteQueue actor={actor} project={project || "all"} />
      {!project ? (
        <p className="siteCard siteNote" role="status">
          {t("Choose one project")}
        </p>
      ) : (
        <>
          <BookTabs tab="check" {...{ go, project, period, t }} />
          <Month
            {...{ period, t }}
            language={actor.language}
            change={(m) => go(checkPath, "All", "", project, { q: m })}
          />
          {told && (
            <p className="siteNote" role="status">
              {t(told)}
            </p>
          )}
          {!data ? (
            error ? (
              <ApiState error={error} t={t} />
            ) : (
              <p role="status">{t("Loading")}</p>
            )
          ) : (
            <div className="siteScroll rfiGrid">
              <div className="siteList">
                <section className="siteCard">
                  <DeskSection title={t("Entries")} icon={CheckCheck} count={data.checked + " / " + data.rows.length}>
                    {!data.rows.length && (
                      <p className="siteNote" role="status">
                        {t("No approved entry in this month")}
                      </p>
                    )}
                    <ul className="bookSite">
                      {data.rows.map((r) => (
                        <li key={r.id} data-check-entry={r.itemCode}>
                          <div className="bookPick">
                            <span>
                              <b>{[r.itemCode, r.description].filter(Boolean).join(" · ")}</b>
                              <small>{[r.reference, r.place, shortDay(r.measuredOn), r.bill].filter(Boolean).join(" · ")}</small>
                            </span>
                            <span className="bookFigure">
                              <b>{much(r.quantityMilli, r.unit)}</b>
                              <span>{money(r.amountPaise)}</span>
                            </span>
                          </div>
                          {r.checks.length > 0 && (
                            <ul className="bookChecks">
                              {r.checks.map((c) => (
                                <CheckLine key={c.id} {...{ c, look, t }} unit={r.unit} />
                              ))}
                            </ul>
                          )}
                          {data.can.record && Object.keys(allLevels).some((l) => !r.checks.some((c) => c.level === l && !c.can)) && (
                            <div className="siteButtons">
                              <button type="button" className="siteView" onClick={() => record(r)}>
                                {t("Record client check")}
                              </button>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </DeskSection>
                </section>
              </div>
              <div className="siteList">
                <section className="siteCard">
                  <DeskSection title={t("Share checked, by value")} icon={Percent}>
                    <ul className="bookShares">
                      {data.shares.map((x) => (
                        <li key={x.level} data-share={x.level} data-word={x.word}>
                          <span>
                            <b>{t(x.label)}</b>
                            <small>
                              {percent(x.shareBp)}
                              {x.needBp > 0 && " · " + t("Contract") + " " + percent(x.needBp)} · {money(x.donePaise)}
                            </small>
                          </span>
                          <span className="siteState" data-tone={{ ON_PLAN: "good", SHORT: "bad" }[x.word]}>
                            {t(shareWords[x.word])}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </DeskSection>
                </section>
              </div>
            </div>
          )}
        </>
      )}
      {row && (
        <CheckForm
          {...{ actor, row, t }}
          projectId={project}
          today={data.today}
          close={() => record(null)}
          done={(answer) => {
            record(null);
            tell(answer.queued ? "Saved on this phone. It goes when there is signal." : "Saved");
            refresh();
          }}
        />
      )}
      {large}
    </div>
  );
}
