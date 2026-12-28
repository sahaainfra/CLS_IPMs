import { useState } from "react";
import { comparisonPath } from "../../../shared/subcontracts";
import { cash } from "../../../shared/rupees";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { shortMoney } from "../../platform/workdesk/HomeWidgets";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { ScopedHome } from "../../platform/workdesk/ScopedHome";
import { WhenVisible } from "../../platform/workdesk/WhenVisible";
import { fullDate } from "../fin/words";
import { Used, usedText, Word } from "./BudgetComparisonTable";
import { phoneTiles, subHomeConfig } from "./subHomeConfig";
import { subText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./subcontracts.css";
const measurePath = "/ctr/measurements",
  billPath = "/ctr/sub-bills";
export default function SubHomePage(props) {
  const { actor, route, scope, hasPath, go } = props,
    t = subText(actor.language),
    phone = usePhone(),
    [version, reload] = useState(0);
  const can = (right) => actor.permissions.includes(right),
    shown = phoneTiles(can);
  return (
    <div className={"finSetup subHome" + (route.id ? "" : " folded")}>
      <ScopedHome
        key={version}
        {...props}
        authenticated
        module="ctr/sub"
        t={t}
        homeConfig={{
          ...subHomeConfig,
          text: t,
          tiles: phone
            ? subHomeConfig.tiles.filter((tile) => shown.includes(tile.key))
            : subHomeConfig.tiles,
          rowToItem: (row, say) => ({
            ...subHomeConfig.rowToItem(row, say),
            openPermission: hasPath(row.link.split("?")[0])
              ? undefined
              : "none",
          }),
          lead: (data) =>
            !route.id && (
              <div className="subLead">
                <Budgets
                  {...{ data, t, phone }}
                  open={(project) => go(comparisonPath, "All", "", project)}
                  scope={scope}
                />
                <Decisions
                  rows={data.decisions}
                  t={t}
                  open={(row) =>
                    hasPath(row.link.split("?")[0])
                      ? () => props.follow(row.link)
                      : null
                  }
                />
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
          sidebar: (data) =>
            data.chart && (
              <Charts chart={data.chart} projects={data.projects} t={t} />
            ),
        }}
      />
      <PhoneActionBar t={t}>
        {hasPath(measurePath) && can("ctr.jms.create") && (
          <button className="primary" onClick={() => go(measurePath)}>
            {t("Measure")}
          </button>
        )}
        {hasPath(billPath) && can("ctr.subbill.create") && (
          <button onClick={() => go(billPath + "/new")}>{t("New bill")}</button>
        )}
      </PhoneActionBar>
    </div>
  );
}
// One row for each project: what is allowed, ordered, measured and billed.
function Budgets({ data, t, open, scope, phone }) {
  const { money, budget } = data.rights;
  const columns = [
    budget && ["Budget", "budgetPaise"],
    money && ["Work order value", "orderPaise"],
    money && ["Measured", "measuredPaise"],
    money && ["Billed", "billedPaise"],
    money && ["Balance to bill", "balancePaise"],
    budget && ["Budget left", "leftPaise"],
  ].filter(Boolean);
  return (
    <section className="panel padBox subBudgets">
      <div className="subHead">
        <h2>{t("Budget against work orders")}</h2>
        <button type="button" onClick={() => open(scope)}>
          {t("Open the full comparison")}
        </button>
      </div>
      {phone || !columns.length ? (
        <ul>
          {data.comparison.map((r) => (
            <li key={r.project}>
              <button
                type="button"
                className="treeLeaf"
                onClick={() => open(r.project)}
              >
                <span>
                  <b>{r.name}</b>
                  <small>
                    {[
                      money &&
                        t("Work orders") + " " + shortMoney(r.orderPaise),
                      budget && t("Used") + " " + usedText(r.usedBp),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <Word word={r.word} t={t} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="finRates">
          <table>
            <thead>
              <tr>
                <th scope="col">{t("Project")}</th>
                {columns.map(([label]) => (
                  <th key={label} scope="col" className="num">
                    {t(label)}
                  </th>
                ))}
                {budget && (
                  <th scope="col" className="num">
                    {t("Used")}
                  </th>
                )}
                <th scope="col">{t("Status")}</th>
              </tr>
            </thead>
            <tbody>
              {data.comparison.map((r) => (
                <tr key={r.project}>
                  <th scope="row">{r.name}</th>
                  {columns.map(([label, key]) => (
                    <td key={label} className="num">
                      {cash(r[key])}
                    </td>
                  ))}
                  {budget && (
                    <td className="num">
                      <Used row={r} />
                    </td>
                  )}
                  <td>
                    <Word word={r.word} t={t} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
function Decisions({ rows, t, open }) {
  if (!rows.length) return null;
  return (
    <section className="panel padBox subDecisions">
      <h2>{t("Needs a decision")}</h2>
      <ul>
        {rows.map((r) => {
          const go = open(r),
            amount = r.amountPaise == null ? "" : cash(r.amountPaise);
          return (
            <li key={r.id}>
              <span>
                <b>{r.reference}</b>{" "}
                {r.kind === "DISPUTED" ? (
                  <>
                    {t(
                      r.name +
                        " disputes " +
                        (amount || "the debit") +
                        " for " +
                        r.about,
                    )}
                    {r.answer && ": “" + r.answer + "”"}. {t("Decide.")}
                  </>
                ) : (
                  <>
                    {[r.name, amount].filter(Boolean).join(", ")}{" "}
                    {r.due
                      ? t("approved, due " + fullDate(r.due))
                      : t("Approved")}
                    : {t("on hold")}, {t(r.reason)}.
                  </>
                )}
              </span>
              {go && (
                <button type="button" onClick={go}>
                  {t("Open")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
const monthName = (month) =>
  new Date(month + "-01").toLocaleDateString("en-GB", {
    month: "short",
    timeZone: "UTC",
  });
const Bar = ({ label, share, text, title = undefined }) => (
  <div className="subBar" title={title}>
    <small>{label}</small>
    <span>
      <span style={{ width: Math.max(0, share) + "%" }} />
    </span>
    <b>{text}</b>
  </div>
);
const top = (values) => Math.max(1, ...values.map((v) => v ?? 0));
function Charts({ chart, projects, t }) {
  const heads = [
      ["Budget", "budget"],
      ["Work orders", "ordered"],
      ["Measured", "measured"],
      ["Billed", "billed"],
    ].filter(([, key]) => chart.projects.some((p) => p[key] != null)),
    most = top(chart.projects.flatMap((p) => heads.map(([, k]) => p[k]))),
    peak = top(chart.months.flatMap((m) => [m.certified, m.committed]));
  return (
    <div className="panel padBox subCharts">
      <section>
        <h2>{t("Budget, ordered, measured and billed")}</h2>
        {chart.projects.map((p) => (
          <div className="subGroup" key={p.project}>
            <b>{projects.find((x) => x.code === p.project)?.name}</b>
            {heads.map(([label, key]) => (
              <Bar
                key={key}
                label={t(label)}
                share={(100 * p[key]) / most}
                text={shortMoney(p[key])}
                title={cash(p[key])}
              />
            ))}
          </div>
        ))}
      </section>
      <section>
        <h2>{t("Certified and committed by month")}</h2>
        {[
          ["Certified in the month", "certified"],
          ["Committed at its end", "committed"],
        ].map(([label, key]) => (
          <div className="subMonths" key={key}>
            <span>
              {t(label)}
              <b>{shortMoney(chart.months.at(-1)[key])}</b>
            </span>
            <ol>
              {chart.months.map((m) => {
                const words = monthName(m.month) + ": " + cash(m[key]);
                return (
                  <li key={m.month} title={words} aria-label={words}>
                    <span style={{ height: (100 * m[key]) / peak + "%" }} />
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
        <small className="muted">
          {monthName(chart.months[0].month)} –{" "}
          {monthName(chart.months.at(-1).month)}
        </small>
      </section>
      <section>
        <h2>{t("Certified against time gone")}</h2>
        {!chart.orders.length && (
          <p className="muted">{t("No live work orders")}</p>
        )}
        {chart.orders.map((o) => (
          <div className="subGroup" key={o.id}>
            <b>
              {o.reference} · {o.name}
            </b>
            <Bar
              label={t("Certified")}
              share={o.certifiedBp / 100}
              text={usedText(o.certifiedBp)}
            />
            {o.timeBp == null ? (
              <small className="muted">{t("No end date")}</small>
            ) : (
              <Bar
                label={t("Time gone")}
                share={o.timeBp / 100}
                text={usedText(o.timeBp)}
              />
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
