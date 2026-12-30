import { Coins, ReceiptIndianRupee, Truck } from "lucide-react";
import { useState } from "react";
import { centreKinds, meterUnits } from "../../../../shared/finCentres";
import { say } from "../../../../shared/words/say";
import { useServerData } from "../../../platform/shell/useNavigation";
import { ApiState } from "../../../platform/workdesk/ApiState";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { fullDate } from "../words";
import {
  BudgetWord,
  daysOf,
  Figures,
  money,
  monthWord,
  percent,
  Period,
  quantity,
  State,
  year,
} from "./parts";
// One centre: what it earned, what it cost by head and cost code, its share of
// the head office and the result, with the budget of the same codes beside it.
export function CentreStatement({ id, parent, back, lang, t }) {
  const [choice, choose] = useState(year),
    wide = !usePhone(899),
    { data: d, error } = useServerData(
      true,
      "fin/centres/" + encodeURIComponent(id) + "/statement",
      "",
      daysOf(choice),
      "",
      true,
    );
  return (
    <div className="accPage centrePage" data-statement={id}>
      <PageHeader
        title={d?.name || t(d ? centreKinds[d.kind] : "Statement of the centre")}
        parent={t(parent)}
        t={t}
        glyph={<Coins />}
        back={back}
      />
      <div className="postBar">
        <span className="accNote">
          {d &&
            [
              t(centreKinds[d.kind]),
              fullDate(d.from) + " – " + fullDate(d.to),
            ].join(" · ")}
        </span>
        <Period value={choice} withYear {...{ choose, lang, t }} />
      </div>
      {!d ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <>
          <Figures
            t={t}
            rows={[
              [
                d.kind === "MACHINE" ? "Hire earned" : "Revenue",
                money(d.revenuePaise),
              ],
              [d.kind === "MACHINE" ? "Running cost" : "Cost", money(d.costPaise)],
              ...(["PROJECT", "HEAD_OFFICE"].includes(d.kind)
                ? [
                    [
                      d.kind === "PROJECT"
                        ? "Share of the head office"
                        : "Shared with the projects",
                      money(Math.abs(d.sharePaise)),
                    ],
                  ]
                : []),
              ["Result", money(d.resultPaise), d.resultPaise < 0 ? "bad" : "good"],
              ["Margin", percent(d.marginBp)],
            ]}
          />
          {d.kind === "MACHINE" ? (
            <Machine {...{ d, wide, lang, t }} />
          ) : (
            <Money {...{ d, wide, t }} />
          )}
        </>
      )}
    </div>
  );
}
function Money({ d, wide, t }) {
  const project = d.kind === "PROJECT",
    columns = [
      ["In the books", "paise"],
      ...(project
        ? [
            ["Budget", "budgetPaise"],
            ["Committed", "committedPaise"],
            ["Actual", "actualPaise"],
            ["Balance", "balancePaise"],
            ["Variance", "variancePaise"],
          ]
        : []),
    ],
    title = (r) => (r.code ? r.code + " · " + t(r.name) : t(r.name));
  return (
    <>
      {d.revenue.length > 0 && (
        <section className="accCard">
          <DeskSection title={t("Revenue")} icon={ReceiptIndianRupee}>
            <ul className="accLevels">
              {d.revenue.map((r) => (
                <li key={r.account} data-revenue={r.account}>
                  <span>{r.account + " · " + t(r.name)}</span>
                  <b className="postMoney">{money(r.paise)}</b>
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      )}
      <section className="accCard">
        <DeskSection
          title={t("Cost by head and cost code")}
          icon={Coins}
          count={d.costs.length}
        >
          {!d.costs.length ? (
            <p className="accNote centreEmpty">{t("No cost in this period")}</p>
          ) : wide ? (
            <div className="accTable centreTable">
              <table>
                <thead>
                  <tr>
                    <th>{t("Cost code")}</th>
                    {columns.map(([label]) => (
                      <th key={label} className="num">
                        {t(label)}
                      </th>
                    ))}
                    {project && <th>{t("Status")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {d.costs.map((r) => (
                    <tr key={r.code ?? r.name} data-cost={r.code ?? ""}>
                      <th scope="row">
                        {title(r)}
                        {r.head && r.code && <small>{t(r.head)}</small>}
                      </th>
                      {columns.map(([label, k]) => (
                        <td key={k} className="num postMoney">
                          {money(r[k])}
                        </td>
                      ))}
                      {project && (
                        <td>
                          <BudgetWord word={r.word} t={t} />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <ul className="accLevels">
              {d.costs.map((r) => (
                <li key={r.code ?? r.name} data-cost={r.code ?? ""}>
                  <span>
                    <b>{title(r)}</b>
                    {project && r.budgetPaise != null && (
                      <small>
                        {t("Budget") + " " + money(r.budgetPaise)} ·{" "}
                        {t("Balance") + " " + money(r.balancePaise)}
                      </small>
                    )}
                  </span>
                  <b className="postMoney">{money(r.paise)}</b>
                  {project && <BudgetWord word={r.word} t={t} />}
                </li>
              ))}
            </ul>
          )}
          {project && (
            <p className="accNote">
              {t(
                "The budget, committed and actual figures are of the whole project, as the budget page shows them",
              )}
              {d.shareBudgetPaise > 0 &&
                " · " +
                  t("Budget for the share of the head office") +
                  " " +
                  money(d.shareBudgetPaise)}
            </p>
          )}
          {d.kind === "PLANT" && (
            <p className="accNote">
              {t(
                "The plant earns when a site accepts a delivery. That entry is not made yet",
              )}
            </p>
          )}
        </DeskSection>
      </section>
    </>
  );
}
function Machine({ d, wide, lang, t }) {
  const unit = (r) => t(meterUnits[r.meter]),
    parts = [
      ["Owning cost", "owningPaise"],
      ["Operator", "operatorPaise"],
      ["Repairs", "repairsPaise"],
    ];
  return (
    <section className="accCard">
      <DeskSection title={t("Month by month")} icon={Truck} count={d.months.length}>
        {!d.months.length ? (
          <p className="accNote centreEmpty">
            {t("No approved cost sheet in this period")}
          </p>
        ) : wide ? (
          <div className="accTable centreTable">
            <table>
              <thead>
                <tr>
                  <th>{t("Month")}</th>
                  <th className="num">{t("Worked")}</th>
                  <th className="num">{t("Rate")}</th>
                  <th className="num">{t("Hire earned")}</th>
                  {parts.map(([label]) => (
                    <th key={label} className="num">
                      {t(label)}
                    </th>
                  ))}
                  <th className="num">{t("Result")}</th>
                </tr>
              </thead>
              <tbody>
                {d.months.map((r) => (
                  <tr key={r.number} data-month={r.month}>
                    <th scope="row">
                      {monthWord(r.month, lang)}
                      <small>{r.number}</small>
                    </th>
                    <td className="num">
                      {quantity(r.quantityMilli)} {unit(r)}
                    </td>
                    <td className="num postMoney">{money(r.ratePaise)}</td>
                    <td className="num postMoney">
                      <Charged {...{ r, t }} />
                    </td>
                    {parts.map(([label, k]) => (
                      <td key={k} className="num postMoney">
                        {money(r[k])}
                      </td>
                    ))}
                    <td className="num postMoney">
                      {r.chargedPaise == null || r.costPaise == null
                        ? "—"
                        : money(r.chargedPaise - r.costPaise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="accLevels">
            {d.months.map((r) => (
              <li key={r.number} data-month={r.month}>
                <span>
                  <b>{monthWord(r.month, lang)}</b>
                  <small>
                    {quantity(r.quantityMilli)} {unit(r)}
                    {r.ratePaise != null && " × " + money(r.ratePaise)}
                  </small>
                  <small>
                    {t("Running cost")} {money(r.costPaise)}
                  </small>
                </span>
                <b className="postMoney">
                  <Charged {...{ r, t }} />
                </b>
              </li>
            ))}
          </ul>
        )}
        <p className="accNote">
          {t(
            "Charged at the rate of the last month before it, without diesel. The project pays the diesel with its issue",
          )}
        </p>
        {d.repairsBookedPaise > 0 && (
          <p className="accNote">
            {say(lang, "Bills of repairs in the books in this period: {amount}", {
              amount: money(d.repairsBookedPaise),
            })}
          </p>
        )}
      </DeskSection>
    </section>
  );
}
const Charged = ({ r, t }) =>
  r.chargedPaise == null ? (
    <State tone="off">{t("Not charged")}</State>
  ) : (
    money(r.chargedPaise)
  );
