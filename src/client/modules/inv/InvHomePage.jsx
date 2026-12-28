import { useState } from "react";
import {
  homePath,
  issuesPath,
  myDayPath,
  receiptsPath,
  reconCreate,
  reconsPath,
  reorderPath,
} from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { BudgetCompare } from "../../platform/workdesk/BudgetCompare";
import { shortMoney } from "../../platform/workdesk/HomeWidgets";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { ScopedHome } from "../../platform/workdesk/ScopedHome";
import { WhenVisible } from "../../platform/workdesk/WhenVisible";
import { fullDate } from "../fin/words";
import { homeConfig } from "./homeConfig";
import MyDay from "./MyDay";
import { NoStore } from "./NoStore";
import { storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
// The Storekeeper's phone opens Stores on the day. The figures are one tap away.
export default function InvHomePage(props) {
  const { actor, route, hasPath } = props,
    keeper = ["inv.grn.create", "inv.issue.create"].every((right) =>
      actor.permissions.includes(right),
    ),
    plain = !route.id && !route.tab && (!route.chip || route.chip === "All");
  return usePhone() && keeper && plain && hasPath(myDayPath) ? (
    <MyDay {...props} />
  ) : (
    <Figures {...props} />
  );
}
function Figures(props) {
  const { actor, route, scope, hasPath, go } = props,
    t = storesText(actor.language),
    [storeId, choose] = useState(""),
    [version, reload] = useState(0);
  // A choice of another project starts with all its stores again.
  const [seen, see] = useState(scope);
  if (seen !== scope) {
    see(scope);
    choose("");
  }
  const opens = (path) => hasPath(path),
    can = (right) => actor.permissions.includes(right);
  const receive = opens(receiptsPath) && can("inv.grn.create"),
    issue = opens(issuesPath) && can("inv.issue.create");
  return (
    <div className={"finSetup storesHome" + (route.id ? "" : " folded")}>
      <ScopedHome
        key={version}
        {...props}
        authenticated
        module="inv"
        query={storeId ? { storeId } : null}
        t={t}
        homeConfig={{
          ...homeConfig,
          text: t,
          // A list of a later prompt opens once its page is there.
          tiles: homeConfig.tiles.map((tile) =>
            opens(tile.to) ? tile : { ...tile, to: homePath },
          ),
          rowToItem: (row, say) => ({
            ...homeConfig.rowToItem(row, say),
            openPermission: opens(row.link.split("?")[0]) ? undefined : "none",
          }),
          headerProject: (data) =>
            data.stores.length > 1 || storeId ? (
              <select
                className="singleProject"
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
            ) : null,
          lead: (data) => (
            <div className="storesLead">
              <NoStore {...{ scope, go, hasPath, t }} />
              <Deliveries
                rows={data.deliveries}
                receive={
                  receive &&
                  ((d) =>
                    go(receiptsPath, "All", "", d.project, { schedule: d.id }))
                }
                t={t}
              />
              <RunningOut
                rows={data.runningOut}
                ask={
                  opens(reorderPath) &&
                  can("inv.reorder.edit") &&
                  ((r) => go(reorderPath, "All", r.id, r.project))
                }
                t={t}
              />
              {opens(reconsPath) && can(reconCreate) && (
                <div className="finButtons procStart">
                  <button
                    type="button"
                    onClick={() =>
                      go(reconsPath, "All", "", scope, { q: "new" })
                    }
                  >
                    {t("Create material reconciliation")}
                  </button>
                </div>
              )}
            </div>
          ),
          extraFacts: (row) =>
            row.docType && (
              <WhenVisible key={row.id}>
                <ApprovalProtocol
                  docType={row.docType}
                  docId={row.docId}
                  language={actor.language}
                  onChange={() => reload((n) => n + 1)}
                />
              </WhenVisible>
            ),
          sidebar: (data) => data.chart && <Weeks chart={data.chart} t={t} />,
        }}
        after={(data) =>
          !route.id &&
          data.compare.length > 0 && (
            <BudgetCompare
              module="inv"
              scope={scope}
              actor={actor}
              rows={data.compare}
              t={t}
            />
          )
        }
      />
      <PhoneActionBar t={t}>
        {receive && (
          <button className="primary" onClick={() => go(receiptsPath)}>
            {t("Receive")}
          </button>
        )}
        {issue && <button onClick={() => go(issuesPath)}>{t("Issue")}</button>}
      </PhoneActionBar>
    </div>
  );
}
function Deliveries({ rows, receive, t }) {
  if (!rows.length) return null;
  return (
    <section className="panel padBox storesDeliveries">
      <h2>{t("Deliveries to receive")}</h2>
      <ul>
        {rows.map((d) => (
          <li key={d.id}>
            <span>
              <b>{d.item}</b>
              <small>
                {d.reference} · {d.vendor}
              </small>
            </span>
            <span className="procFigures">
              {d.quantity}
              <small>
                {fullDate(d.due)} ·{" "}
                <b className={"status " + (d.lateDays ? "Late" : "Waiting")}>
                  {t(
                    d.lateDays
                      ? "Late " +
                          d.lateDays +
                          " day" +
                          (d.lateDays > 1 ? "s" : "")
                      : "Due today",
                  )}
                </b>
              </small>
            </span>
            {receive && (
              <button onClick={() => receive(d)}>{t("Receive")}</button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
function RunningOut({ rows, ask, t }) {
  return (
    <section className="panel padBox storesOut">
      <h2>{t("Running out")}</h2>
      {rows.length === 0 && (
        <p className="muted">{t("Nothing runs out before its next load")}</p>
      )}
      <ul>
        {rows.map((r) => (
          <li key={r.id}>
            <span>
              <b>{r.item}</b>, {r.store}: {r.stock},{" "}
              {t("about " + r.days + " days at the last 14 days' use")}
              {r.withTransit != null &&
                " (" + r.withTransit + " " + t("with what is in transit") + ")"}
              . {r.next.length === 0 && t("No open order") + "."}
              {r.next.map((n, i) => (
                <span key={n.reference}>
                  {i ? ", " + t("then") : t("Next") + ":"} {n.reference}{" "}
                  {n.quantity} {n.on ? "· " + fullDate(n.on) : t("in transit")}
                </span>
              ))}
            </span>
            {ask && (
              <button onClick={() => ask(r)}>{t("Ask Procurement")}</button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
// Six weeks of each store: the value at the end of the week, and what was
// given out in it.
function Weeks({ chart, t }) {
  return (
    <div className="panel padBox storesWeeks">
      {[
        ["Stock value by store", "value"],
        ["Issues by week", "issued"],
      ].map(([title, key]) => {
        const max = Math.max(1, ...chart.rows.flatMap((r) => r[key]));
        return (
          <section key={key}>
            <h2>{t(title)}</h2>
            {chart.rows.map((r) => (
              <div className="storesWeek" key={r.id}>
                <span>
                  {r.name}
                  <b>{shortMoney(r[key].at(-1))}</b>
                </span>
                <ol>
                  {r[key].map((n, i) => {
                    const words =
                      t("Week to") +
                      " " +
                      fullDate(chart.weeks[i]) +
                      ": " +
                      cash(n);
                    return (
                      <li key={chart.weeks[i]} title={words} aria-label={words}>
                        <span style={{ height: (100 * n) / max + "%" }} />
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))}
          </section>
        );
      })}
      <small className="muted">
        {t("Week to")} {fullDate(chart.weeks[0])} –{" "}
        {fullDate(chart.weeks.at(-1))}
      </small>
    </div>
  );
}
