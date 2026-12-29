import { useState } from "react";
import { CircleQuestionMark, Plus } from "lucide-react";
import { priorities } from "../../../shared/engg";
import { queriesPath as path, queryPath, raisePath } from "../../../shared/enggMovement";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { useWords } from "./drawingParts";
import { drawingNames, MoveTable, QueryState, queryTone, Views } from "./movementParts";
import { Query } from "./Query";
import { Pages } from "./Register";
import "./engg.css";
import "./register.css";
import "./submittals.css";
import "./movement.css";
// Technical queries (TQ): what the site asked the designer, who has it, and what
// is late. One query opens on its own page.
export default function Queries(props) {
  const { actor, go, scope, route } = props,
    { t, dates } = useWords(actor);
  return route.id ? (
    <Query
      key={route.id}
      {...{ actor, go, scope, t, dates }}
      id={route.id}
      first={route.tab}
      back={() => go(path, "All", "", scope)}
    />
  ) : (
    <List key={scope} {...{ actor, go, scope, t, dates }} />
  );
}
function List({ actor, go, scope, t, dates }) {
  const phone = usePhone(),
    narrow = usePhone(1079),
    [view, pick] = useState(""),
    [q, ask] = useState({ q: "", priority: "" }),
    [page, turn] = useState(1),
    { data: d, error } = useServerData(
      true,
      "engg/rfis",
      "",
      {
        projectId: scope || "all",
        ...Object.fromEntries(Object.entries({ ...q, view }).filter(([, v]) => v)),
        page: String(page),
      },
      "",
      true,
    ),
    change = (more) => {
      turn(1);
      ask((x) => ({ ...x, ...more }));
    },
    open = (x) => go(queryPath, "All", x.id, x.projectId),
    add = d?.canRaise.length > 0 && (
      <button
        type="button"
        className={phone ? "primary" : "deskAction"}
        onClick={() => go(raisePath, "All", "", scope)}
      >
        <Plus size={16} aria-hidden="true" />
        {t("Raise query")}
      </button>
    );
  return (
    <div className="enggPage dspPage regPage movePage">
      <PageHeader
        title={t("Technical queries (TQ)")}
        parent={t("Drawings")}
        glyph={<CircleQuestionMark />}
        t={t}
        back={() => go("/home", "All", "", scope)}
        primary={phone ? null : add || null}
      />
      {!d ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <>
          <Toolbar
            t={t}
            filterSheet={phone}
            active={!!q.priority}
            search={
              <input
                type="search"
                value={q.q}
                aria-label={t("Search number, words or drawing")}
                placeholder={t("Search number, words or drawing")}
                onChange={(e) => change({ q: e.target.value })}
              />
            }
            filters={
              <select
                aria-label={t("Priority")}
                value={q.priority}
                onChange={(e) => change({ priority: e.target.value })}
              >
                <option value="">{t("All priorities")}</option>
                {Object.entries(priorities).map(([k, word]) => (
                  <option key={k} value={k}>
                    {t(word)}
                  </option>
                ))}
              </select>
            }
          />
          <Views
            label={t("Technical queries (TQ)")}
            t={t}
            at={view}
            choose={(next) => {
              turn(1);
              pick(next);
            }}
            views={[
              ["", "All", d.counts.ALL],
              ["WITH_DESIGNER", "With designer", d.counts.WITH_DESIGNER],
              ["ANSWERED", "To verify", d.counts.ANSWERED],
              ["OVERDUE", "Overdue", d.counts.OVERDUE],
              ["TO_SEND", "Not sent yet", d.counts.TO_SEND],
              ["CLOSED", "Closed", d.counts.CLOSED],
            ]}
          />
          <section className="enggCard dspList" aria-label={t("Technical queries (TQ)")}>
            {!d.rows.length ? (
              <p role="status" className="dspEmpty">
                {t("No technical queries here")}
              </p>
            ) : narrow ? (
              d.rows.map((x) => (
                <WorkRow
                  key={x.id}
                  row={{
                    title: x.reference + " · " + x.question,
                    meta: [x.location ?? x.wbsCode, drawingNames(x.drawings)]
                      .filter(Boolean)
                      .join(" · "),
                    label: t(x.word),
                    status: { good: "Done", bad: "Late", none: "Waiting" }[queryTone(x)] ?? "Progress",
                    offset: null,
                    date:
                      x.state === "CLOSED" || x.state === "WITHDRAWN"
                        ? null
                        : t("due {date}", { date: dates(x.dueOn) }),
                  }}
                  onClick={() => open(x)}
                />
              ))
            ) : (
              <MoveTable
                name="queriesTable"
                rows={d.rows}
                open={open}
                columns={[
                  ["n", t("Number"), (x) => x.reference],
                  ["q", t("Question"), (x) => <>{x.question}<small>{drawingNames(x.drawings)}</small></>],
                  ["l", t("Place"), (x) => <>{x.location ?? "—"}<small>{x.wbsCode}</small></>],
                  ["p", t("Priority"), (x) => <>{t(priorities[x.priority])}{x.holds && <small>{t("Holds work")}</small>}</>],
                  ["w", t("Designer"), (x) => x.designer ?? "—"],
                  ["d", t("Answer due"), (x) => dates(x.dueOn)],
                  ["s", t("Status"), (x) => <QueryState x={x} t={t} />],
                ]}
              />
            )}
          </section>
          <Pages page={d.page} turn={turn} t={t} />
        </>
      )}
      {phone && add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
    </div>
  );
}
