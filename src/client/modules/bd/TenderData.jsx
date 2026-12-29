import { ArrowUpRight, ChevronRight, ClipboardList } from "lucide-react";
import { useState } from "react";
import { tenderDataPath } from "../../../shared/tenders";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar } from "../../platform/workdesk/PageHeader";
import { TenderRecord } from "./TenderRecord";
import { StageWord } from "./tenderParts";
import { tenderText } from "./tenderWords";
import "./rateSetup.css";
import "./tenderData.css";
// The tenders a person is on, and one tender with everything that belongs to it.
// The server decides which tenders and which parts of them.
const size = 50;
const groups = [
  ["live", "Live|tender"],
  ["closed", "Closed"],
  ["", "All"],
];
export default function TenderData(props) {
  const { actor, route, go, scope, hasPath } = props,
    words = tenderText(actor.language),
    { t } = words,
    list = () => go(tenderDataPath, "All", "", scope);
  return (
    <div className="ratePage tdrPage">
      <PageHeader
        t={t}
        title={t("Tender data")}
        glyph={<ClipboardList />}
        parent={t("Tenders")}
        back={
          route.id
            ? list
            : () =>
                go(hasPath("/tenders") ? "/tenders" : "/home", "All", "", scope)
        }
        primary={
          route.id && (
            <button type="button" className="rateView" onClick={list}>
              <ArrowUpRight size={16} aria-hidden="true" />
              {t("View records")}
            </button>
          )
        }
      />
      {route.id ? (
        <TenderRecord key={route.id} {...props} words={words} />
      ) : (
        <TenderList {...props} words={words} />
      )}
    </div>
  );
}
function TenderList({ go, scope, words }) {
  const { t, moment, money } = words,
    [group, pick] = useState("live"),
    [q, search] = useState(""),
    [page, turn] = useState(1),
    { data, error } = useServerData(
      true,
      "bd/tenders",
      "",
      { group, q: q.trim(), page: String(page), size: String(size) },
      "",
      true,
    ),
    open = (id) => go(tenderDataPath, "All", id, scope),
    last = data ? Math.max(1, Math.ceil(data.page.total / size)) : 1;
  return (
    <>
      <Toolbar
        t={t}
        filterSheet={false}
        active={group !== "live"}
        search={
          <input
            type="search"
            value={q}
            maxLength={100}
            aria-label={t("Find a tender")}
            placeholder={t("Number, work or client")}
            onChange={(e) => {
              search(e.target.value);
              turn(1);
            }}
          />
        }
        tabs={
          <DeskTabs label={t("Tenders")}>
            {groups.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={group === key}
                onClick={() => {
                  pick(key);
                  turn(1);
                }}
              >
                {t(label)}
              </button>
            ))}
          </DeskTabs>
        }
      />
      {!data ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading…")}</p>
        )
      ) : (
        <section className="rateCard tdrList">
          {!data.rows.length ? (
            <p className="rateNote" role="status">
              {t(
                q.trim() ? "No tender like this" : "You are on no tender here",
              )}
            </p>
          ) : (
            <table className="tdrTable">
              <thead>
                <tr>
                  <th>{t("Tender")}</th>
                  <th>{t("Name of work")}</th>
                  <th>{t("Client")}</th>
                  <th className="num">{t("Estimated cost")}</th>
                  <th>{t("Bids close")}</th>
                  <th>{t("Stage")}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr
                    key={r.id}
                    data-tender={r.reference}
                    onClick={() => open(r.id)}
                  >
                    <td className="tdrNo">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          open(r.id);
                        }}
                      >
                        {r.reference}
                        <ChevronRight size={15} aria-hidden="true" />
                      </button>
                    </td>
                    <td className="tdrName">{r.name}</td>
                    <td className="tdrClient">{r.client}</td>
                    <td className="tdrCost num">{money(r.estimatedPaise)}</td>
                    <td className="tdrCloses">{moment(r.submissionAt)}</td>
                    <td className="tdrStage">
                      <StageWord stage={r.stage} t={t} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {last > 1 && (
            <div className="tdrPages">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => turn(page - 1)}
              >
                {t("Previous")}
              </button>
              <span>
                {page} / {last}
              </span>
              <button
                type="button"
                disabled={page >= last}
                onClick={() => turn(page + 1)}
              >
                {t("Next")}
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
