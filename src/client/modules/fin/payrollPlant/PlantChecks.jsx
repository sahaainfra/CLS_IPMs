import { Factory } from "lucide-react";
import {
  bookWords,
  plantWords,
  poolParts,
  waitWords,
} from "../../../../shared/finPayrollPlant";
import { cash } from "../../../../shared/rupees";
import { say } from "../../../../shared/words/say";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { Figures, money, monthWord, quantity, State } from "../centres/parts";
import { bookTones, Fact, Word } from "./PayrollChecks";
// A concrete plant: what it cost in the month, what it charged to the works for
// the loads that they received, and the difference, which is shown and not hidden.
const tones = { EQUAL: "good", UNDER: "bad", OVER: "wait", OPEN: "wait", NO_LOADS: "wait" };
const cubic = (milli) => quantity(milli) + " m³";
export function PlantChecks({ d, wide, lang, t }) {
  if (!d.rows.length)
    return <p className="accNote">{t("No concrete plant here")}</p>;
  return d.rows.map((r) => (
    <section className="accCard" key={r.id} data-plant={r.project}>
      <DeskSection title={r.code + " · " + r.name} icon={Factory}>
        <Figures
          t={t}
          rows={[
            ["Cost of the plant", cash(r.poolPaise)],
            ["Charged to the works", cash(r.chargedPaise)],
            ["Variance", cash(r.variancePaise)],
            ["Concrete received", cubic(r.deliveredMilli)],
          ]}
        />
        <p className="payWord">
          <Word of={r.word} words={plantWords} tones={tones} t={t} />
          {r.closed ? null : <small>{t("The cost of an open month still changes")}</small>}
        </p>
        <dl className="centreFacts">
          {r.pool.map((x) => (
            <Fact key={x.part} label={poolParts[x.part]} t={t}>
              {cash(x.paise)}
            </Fact>
          ))}
          <Fact label="Charges in the books" t={t}>
            {cash(r.booksPaise)}{" "}
            <Word of={r.booksWord} words={bookWords} tones={bookTones} t={t} />
          </Fact>
          {r.waiting.map((w) => (
            <Fact key={w.reason} label="Not charged yet" t={t}>
              {say(lang, "Loads: {n}", { n: w.loads })} · {cubic(w.milli)}{" "}
              <State tone="wait">{t(waitWords[w.reason])}</State>
            </Fact>
          ))}
          {r.rejected.loads > 0 && (
            <Fact label="Rejected loads, cost of poor quality" t={t}>
              {say(lang, "Loads: {n}", { n: r.rejected.loads })} ·{" "}
              {cubic(r.rejected.milli)} · {cash(r.rejected.booksPaise)}
            </Fact>
          )}
        </dl>
        <Grades {...{ r, wide, lang, t }} />
      </DeskSection>
    </section>
  ));
}
function Grades({ r, wide, lang, t }) {
  const basis = (g) =>
      g.chargedMonth &&
      say(lang, "Cost of {month}", { month: monthWord(g.chargedMonth, lang) }),
    against = (g) =>
      g.differencePaise == null
        ? null
        : g.differencePaise > 0
          ? "Above the rate analysis"
          : g.differencePaise < 0
            ? "Below the rate analysis"
            : "Equal to the rate analysis";
  if (!wide)
    return (
      <ul className="accRows">
        {r.grades.map((g) => (
          <li key={g.grade} data-grade={g.grade}>
            <div className="payRow">
              <span>
                <b>
                  {g.grade} · {money(g.costPaise)}
                </b>
                <small>
                  {t("Produced")} {cubic(g.producedMilli)} · {t("Received")}{" "}
                  {cubic(g.deliveredMilli)}
                </small>
                {g.chargedPaise != null && (
                  <small>
                    {t("Charged at")} {cash(g.chargedPaise)} · {basis(g)}
                  </small>
                )}
                {g.analysisPaise != null && (
                  <small>
                    {t("Rate analysis")} {g.analysisNo} {cash(g.analysisPaise)} ·{" "}
                    {t(against(g))}
                  </small>
                )}
              </span>
            </div>
          </li>
        ))}
      </ul>
    );
  return (
    <div className="accTable centreTable">
      <table>
        <thead>
          <tr>
            <th>{t("Grade")}</th>
            <th className="num">{t("Produced")}</th>
            <th className="num">{t("Received")}</th>
            <th className="num">{t("Cost of 1 m³")}</th>
            <th className="num">{t("Charged at")}</th>
            <th className="num">{t("Rate analysis")}</th>
          </tr>
        </thead>
        <tbody>
          {r.grades.map((g) => (
            <tr key={g.grade} data-grade={g.grade}>
              <th scope="row">{g.grade}</th>
              <td className="num">{cubic(g.producedMilli)}</td>
              <td className="num">{cubic(g.deliveredMilli)}</td>
              <td className="num postMoney">{money(g.costPaise)}</td>
              <td className="num postMoney">
                {money(g.chargedPaise)}
                <small>{basis(g)}</small>
              </td>
              <td className="num postMoney">
                {money(g.analysisPaise)}
                {against(g) && (
                  <small>
                    {g.analysisNo} · {t(against(g))}
                  </small>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
