import { Truck } from "lucide-react";
import { useState } from "react";
import { assetsPath } from "../../../../shared/finAssets";
import { meterUnits } from "../../../../shared/finCentres";
import { say } from "../../../../shared/words/say";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import {
  Figures,
  Loaded,
  months,
  monthWord,
  percent,
  quantity,
  Result,
} from "../centres/parts";
import { Fact, money, State } from "./parts";
// What each own machine earned as its hire, against what it cost: its wear, its
// operator and its repairs. Insurance and the interest of its loan come with their
// own pages and are named, never guessed.
export function Return({ tools, frame }) {
  const { go, scope, lang, t } = tools,
    [chosen, choose] = useState(null),
    page = useServerData(
      true,
      "fin/assets/machine-return",
      "",
      { projectId: scope || "all", ...(chosen && { month: chosen }) },
      "",
      true,
    ),
    d = page.data;
  return frame(
    <Loaded of={page} t={t}>
      {() => (
        <>
          <div className="postBar">
            <select
              aria-label={t("Month")}
              value={d.to}
              onChange={(e) => choose(e.target.value)}
            >
              {months().map((m) => (
                <option key={m} value={m}>
                  {monthWord(m, lang)}
                </option>
              ))}
            </select>
            {d.openMonths.length > 0 && (
              <State tone="wait">{t("The depreciation of this month is not confirmed")}</State>
            )}
          </div>
          <Figures
            t={t}
            rows={[
              ["Hire earned", money(d.totals.earnedPaise)],
              ["Cost of the machines", money(d.totals.costPaise)],
              ["Result", money(d.totals.resultPaise), d.totals.resultPaise < 0 ? "bad" : "good"],
            ]}
          />
          <p className="accNote">
            {t("Insurance and the interest of a machine loan are not in the cost yet. They come with their own registers.")}
          </p>
          <section className="accCard">
            <DeskSection title={t("Own machines")} icon={Truck} count={d.rows.length}>
              {!d.rows.length && (
                <p className="accNote centreEmpty">
                  {t("No own machine has an asset or a hire")}
                </p>
              )}
              <div className="assetCards">
                {d.rows.map((r) => (
                  <article key={r.machine.id} data-return={r.machine.code}>
                    <header>
                      <span>
                        <b>{r.machine.name}</b>
                        <small>{[r.machine.code, r.project].join(" · ")}</small>
                      </span>
                      {r.idle.length > 0 && (
                        <State tone="wait">
                          {d.from === d.to
                            ? t("Stood idle")
                            : say(lang, "Idle months: {n}", { n: r.idle.length })}
                        </State>
                      )}
                    </header>
                    <dl className="centreFacts">
                      <Fact label="Hire earned" t={t}>
                        {money(r.earnedPaise)}
                        {r.quantityMilli > 0 && (
                          <small>
                            {quantity(r.quantityMilli)} {t(meterUnits[r.meter])}
                          </small>
                        )}
                      </Fact>
                      <Fact label="Depreciation" t={t}>{money(r.depreciationPaise)}</Fact>
                      <Fact label="Operator" t={t}>{money(r.operatorPaise)}</Fact>
                      <Fact label="Repairs" t={t}>{money(r.repairsPaise)}</Fact>
                      <Fact label="Result" t={t}>
                        <Result paise={r.resultPaise} t={t} />
                      </Fact>
                      <Fact label="Return on the value in the books" t={t}>
                        {r.asset ? (
                          <>
                            {percent(r.returnBp)}
                            <small>{money(r.bookPaise)}</small>
                          </>
                        ) : (
                          <State tone="bad">{t("No asset is linked")}</State>
                        )}
                      </Fact>
                    </dl>
                    {r.asset && (
                      <button
                        type="button"
                        onClick={() => go(assetsPath, "All", r.asset.id, scope)}
                      >
                        {t("Open the asset")}
                      </button>
                    )}
                  </article>
                ))}
              </div>
            </DeskSection>
          </section>
        </>
      )}
    </Loaded>,
  );
}
