import {
  Building2,
  ChevronRight,
  Factory,
  Landmark,
  Truck,
  WalletCards,
} from "lucide-react";
import { useState } from "react";
import { meterUnits, profitCentresPath } from "../../../../shared/finCentres";
import { say } from "../../../../shared/words/say";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { finText, fullDate } from "../words";
import { CentreStatement } from "./CentreStatement";
import {
  daysOf,
  Loaded,
  money,
  percent,
  Period,
  quantity,
  Result,
  year,
} from "./parts";
// What earns money: the projects, the own machines, the concrete plant and the
// head office with its other income.
export default function ProfitCentres({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = finText(lang),
    wide = !usePhone(899),
    [choice, choose] = useState(year),
    page = useServerData(
      !route.id,
      "fin/profit-centres",
      "",
      { projectId: scope || "all", ...daysOf(choice) },
      "",
      true,
    ),
    open = (id) => go(profitCentresPath, "All", id, scope);
  if (route.id)
    return (
      <CentreStatement
        key={route.id}
        id={route.id}
        parent="Profit centres"
        back={() => go(profitCentresPath, "All", "", scope)}
        {...{ lang, t }}
      />
    );
  const group = (title, icon, rows, machine = false) =>
    rows.length > 0 && (
      <section className="accCard" data-group={title}>
        <DeskSection title={t(title)} icon={icon} count={rows.length}>
          <Rows {...{ rows, machine, wide, open, lang, t }} />
        </DeskSection>
      </section>
    );
  return (
    <div className="accPage centrePage">
      <PageHeader
        title={t("Profit centres")}
        parent={t("Accounts")}
        t={t}
        glyph={<WalletCards />}
        back={() => go(hasPath("/home") ? "/home" : "/", "All", "", scope)}
      />
      <Loaded of={page} t={t}>
        {(d) => (
          <>
            <div className="postBar">
              <span className="accNote">
                {fullDate(d.from)} – {fullDate(d.to)}
              </span>
              <Period value={choice} withYear {...{ choose, lang, t }} />
            </div>
            {group("Projects", Building2, d.projects)}
            {group("Own machines", Truck, d.machines, true)}
            {group("Concrete plant", Factory, d.plants)}
            {d.office && group("Head office", Landmark, [d.office])}
          </>
        )}
      </Loaded>
    </div>
  );
}
const Open = ({ r, lang }) =>
  r.open > 0 && (
    <> · {say(lang, "Months not charged yet: {n}", { n: r.open })}</>
  );
function Rows({ rows, machine, wide, open, lang, t }) {
  const name = (r) => r.name ?? t("Head office"),
    share = rows.some((r) => r.sharePaise);
  if (!wide)
    return (
      <ul className="accRows">
        {rows.map((r) => (
          <li key={r.id} data-centre={r.id}>
            <button
              type="button"
              className="workRow accPick"
              onClick={() => open(r.id)}
            >
              <span>
                <b>{name(r)}</b>
                <small>
                  {machine
                    ? r.project +
                      " · " +
                      quantity(r.quantityMilli) +
                      " " +
                      t(meterUnits[r.meter])
                    : t("Revenue") + " " + money(r.revenuePaise)}
                  {machine && <Open {...{ r, lang }} />}
                </small>
                <small>
                  {t(machine ? "Hire earned" : "Cost")}{" "}
                  {money(machine ? r.revenuePaise : r.costPaise)}
                </small>
                <span className="centreLine">
                  <Result paise={r.resultPaise} t={t} />
                  {r.marginBp != null && <span>{percent(r.marginBp)}</span>}
                </span>
              </span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    );
  return (
    <div className="accTable centreTable">
      <table>
        <thead>
          <tr>
            <th>{t(machine ? "Machine" : "Centre")}</th>
            {machine && <th className="num">{t("Charged")}</th>}
            <th className="num">{t(machine ? "Hire earned" : "Revenue")}</th>
            <th className="num">{t(machine ? "Running cost" : "Cost")}</th>
            {share && <th className="num">{t("Share of the head office")}</th>}
            <th className="num">{t("Result")}</th>
            <th className="num">{t("Margin")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-centre={r.id}>
              <th scope="row">
                <button
                  type="button"
                  className="accLink"
                  onClick={() => open(r.id)}
                >
                  {name(r)}
                </button>
                {machine && (
                  <small>
                    {r.code} · {r.project}
                    <Open {...{ r, lang }} />
                  </small>
                )}
              </th>
              {machine && (
                <td className="num">
                  {quantity(r.quantityMilli)} {t(meterUnits[r.meter])}
                </td>
              )}
              <td className="num postMoney">{money(r.revenuePaise)}</td>
              <td className="num postMoney">{money(r.costPaise)}</td>
              {share && <td className="num postMoney">{money(r.sharePaise)}</td>}
              <td className="num">
                <Result paise={r.resultPaise} t={t} />
              </td>
              <td className="num">{percent(r.marginBp)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
