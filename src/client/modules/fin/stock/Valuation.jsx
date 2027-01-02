import { useState } from "react";
import { Info, Warehouse } from "lucide-react";
import { gapWords, ledgerWords } from "../../../../shared/finStock";
import { Overlay } from "../../../platform/shell/ShellParts";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { Figures, Loaded, money } from "../centres/parts";
import { fullDate } from "../words";
import { Check, figure, Name, Open, Reasons, Table } from "./parts";
// What the stock of each store is worth on a day, and whether the books say the same.
const sides = { stock: "Stock at cost", provision: "Taken off for slow stock" },
  amounts = (broken, off) => [
    ["Cost", (r) => money(r.costPaise), true],
    ...(broken ? [["Damaged", (r) => money(r.damagedPaise), true, (r) => !r.damagedPaise]] : []),
    ...(off ? [["Taken off", (r) => money(r.provisionPaise), true, (r) => !r.provisionPaise]] : []),
    ["Value", (r) => money(r.netPaise), true],
  ];
export function Valuation({ d, t }) {
  const [why, ask] = useState(null),
    [place, open] = useState(null),
    all = d.totals;
  return (
    <>
      <Figures
        t={t}
        rows={[
          ["Stock at cost", money(all.costPaise + all.damagedPaise)],
          ["On the road", money(all.roadPaise)],
          ["Taken off for slow stock", money(all.provisionPaise)],
          ["Value of the stock", money(all.netPaise)],
        ]}
      />
      {d.projects.map((p) => {
        const broken = p.damagedPaise > 0,
          off = p.provisionPaise > 0;
        return (
          <section className="accCard" key={p.id} data-project={p.id} data-net={p.netPaise}>
            <DeskSection title={p.name} icon={Warehouse}>
              <ul className="accLevels stockChecks">
                {Object.entries(sides).map(([key, label]) => (
                  <Check key={key} label={label} side={p[key]} words={ledgerWords} open={() => ask({ p, key })} t={t} />
                ))}
              </ul>
              <Table
                name="stores"
                rows={p.stores}
                keyOf={(r) => r.name}
                columns={[["Store", (r) => <Open onClick={() => open(r)}>{r.name}</Open>], ["Items", (r) => r.items, true], ...amounts(broken, off)]}
                t={t}
              />
              {p.road.length > 0 && (
                <Table
                  name="road"
                  rows={p.road}
                  keyOf={(r) => r.no}
                  columns={[
                    ["On the road", (r) => <Name name={r.no} small={r.fromStore + " – " + r.toStore} />],
                    ["Left on", (r) => fullDate(r.day)],
                    ["Value", (r) => money(r.paise), true],
                  ]}
                  t={t}
                />
              )}
              <Table
                name="categories"
                rows={p.categories}
                keyOf={(r) => r.code || "none"}
                columns={[["Category", (r) => t(r.name)], ["Items", (r) => r.items, true], ...amounts(broken, off)]}
                t={t}
              />
              <p className="stockSum" data-sum={p.netPaise}>
                <span>{t("Value of the stock")}</span>
                <b className="postMoney">{money(p.netPaise)}</b>
              </p>
            </DeskSection>
          </section>
        );
      })}
      <section className="accCard">
        <DeskSection title={t("For the auditor")} icon={Info}>
          <p className="accNote">{t("Every store keeps the weighted average cost of each item. What is taken off slow stock stands in an account of its own.")}</p>
          <p className="accNote">{t("Work that is done and not billed is part of the contract asset. No separate stock of work in progress is kept.")}</p>
        </DeskSection>
      </section>
      {why && <Reasons title={why.p.name + " · " + t(sides[why.key])} side={why.p[why.key]} words={gapWords} close={() => ask(null)} t={t} />}
      {place && <Items place={place} day={d.day} close={() => open(null)} t={t} />}
    </>
  );
}
function Items({ place, day, close, t }) {
  const [page, turn] = useState(1),
    list = useServerData(true, "fin/stock/valuation", "", { storeId: place.id, day, page: String(page) }, "", true);
  return (
    <Overlay title={place.name} close={close} t={t}>
      <div className="accAbout">
        <Loaded of={list} t={t}>
          {(d) => (
            <>
              <ul className="accLevels" data-items={d.total}>
                {d.rows.map((r) => (
                  <li key={r.itemId} data-item={r.code}>
                    <span>
                      <b>{r.item}</b>
                      <small>
                        {r.code} · {figure(r.quantityMilli, r.unit)} · {money(r.ratePaise)}
                      </small>
                      {r.damagedMilli > 0 && (
                        <small>
                          {t("Damaged")} {figure(r.damagedMilli, r.unit)} · {money(r.damagedPaise)}
                        </small>
                      )}
                      {r.provisionPaise > 0 && (
                        <small>
                          {t("Cost")} {money(r.costPaise)} · {t("Taken off")} {money(r.provisionPaise)}
                        </small>
                      )}
                    </span>
                    <span className="postMoney">{money(r.netPaise)}</span>
                  </li>
                ))}
              </ul>
              <p className="stockSum">
                <span>{t("Value of the stock")}</span>
                <b className="postMoney">{money(d.netPaise)}</b>
              </p>
              {(page > 1 || d.more) && (
                <div className="accActs">
                  <button type="button" disabled={page === 1} onClick={() => turn(page - 1)}>
                    {t("Previous page")}
                  </button>
                  <button type="button" disabled={!d.more} onClick={() => turn(page + 1)}>
                    {t("Next page")}
                  </button>
                </div>
              )}
            </>
          )}
        </Loaded>
      </div>
    </Overlay>
  );
}
