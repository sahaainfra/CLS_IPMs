import { Hourglass, Recycle } from "lucide-react";
import { useState } from "react";
import { gapWords, ledgerWords } from "../../../../shared/finStock";
import { bands, reductionStates } from "../../../../shared/stores";
import { say } from "../../../../shared/words/say";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { Figures, money, monthWord, State } from "../centres/parts";
import { Check, figure, Name, Reasons, Table } from "./parts";
// The stock that lies, what the books have taken off it, and the scrap that can be sold.
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
export function Slow({ d, lang, t }) {
  const [why, ask] = useState(null);
  return (
    <>
      <Figures
        t={t}
        rows={[
          ["Slow and not moving", money(sum(d.projects.flatMap((p) => p.rows), "costPaise"))],
          ["Taken off for slow stock", money(sum(d.projects, "reducedPaise"))],
          ["Stock after that", money(sum(d.projects, "currentPaise"))],
        ]}
      />
      {d.projects.map((p) => (
        <section className="accCard" key={p.id} data-project={p.id}>
          <DeskSection title={p.name} icon={Hourglass} count={p.rows.length}>
            <ul className="accLevels stockChecks">
              <Check label="Taken off for slow stock" side={p.provision} words={ledgerWords} open={() => ask(p)} t={t} />
            </ul>
            <Table
              name="ages"
              rows={p.buckets}
              keyOf={(r) => r.label}
              columns={[
                ["Without movement for", (r) => t(r.label)],
                ["Items", (r) => r.items, true],
                ["Cost", (r) => money(r.costPaise), true],
                ["Taken off", (r) => money(r.reducedPaise), true],
                ["Value", (r) => money(r.currentPaise), true],
              ]}
              t={t}
            />
            {p.rows.length ? (
              <Table
                name="slow"
                rows={p.rows}
                keyOf={(r) => r.code}
                columns={[
                  ["Material", (r) => <Name name={r.item} small={r.code + " · " + r.store} />],
                  ["Days", (r) => say(lang, "{n} days", { n: r.days }), true],
                  ["State", (r) => <State tone={r.band === "NON_MOVING" ? "bad" : "wait"}>{t(bands[r.band])}</State>],
                  ["Quantity", (r) => figure(r.quantityMilli, r.unit), true],
                  ["Cost", (r) => money(r.costPaise), true],
                  ["Taken off", (r) => money(r.reducedPaise), true],
                  ["Value", (r) => money(r.currentPaise), true],
                ]}
                t={t}
              />
            ) : (
              <p className="accNote">{t("Nothing lies for too long")}</p>
            )}
            {p.reductions.length > 0 && (
              <Table
                name="reductions"
                rows={p.reductions}
                keyOf={(r) => r.reference}
                columns={[
                  ["Value reduction", (r) => r.reference],
                  ["Month", (r) => monthWord(r.month, lang)],
                  ["Amount", (r) => money(r.amountPaise), true],
                  ["State", (r) => <State tone={r.state === "APPROVED" ? "good" : undefined}>{t(reductionStates[r.state])}</State>],
                  ["Entry in the books", (r) => r.journal ?? "—"],
                ]}
                t={t}
              />
            )}
          </DeskSection>
          {p.scrap.length > 0 && (
            <div data-scrap={p.scrap.length}>
              <DeskSection title={t("Scrap to sell")} icon={Recycle} count={p.scrap.length}>
                <Table
                  name="scrap"
                  rows={p.scrap}
                  keyOf={(r) => r.code}
                  columns={[
                    ["Material", (r) => <Name name={r.item} small={r.code + " · " + r.store} />],
                    ["Quantity", (r) => figure(r.quantityMilli, r.unit), true],
                    ["Value", (r) => money(r.valuePaise), true],
                  ]}
                  t={t}
                />
                <p className="accNote">{t("Its cost stays on the work. The sale is other income.")}</p>
              </DeskSection>
            </div>
          )}
        </section>
      ))}
      {why && <Reasons title={why.name + " · " + t("Taken off for slow stock")} side={why.provision} words={gapWords} close={() => ask(null)} t={t} />}
    </>
  );
}
