// BOQ billing (ERP-147): every item of the client's BOQ with what is done, billed,
// certified and left, and the card of one item with the records behind its figures.
import { useState } from "react";
import { Ruler } from "lucide-react";
import { boqPath, itemSources, itemWords, itemWordTones } from "../../../../../shared/billBoq";
import { billsPath } from "../../../../../shared/bill";
import { useServerData } from "../../../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../../../platform/workdesk/PageHeader";
import { money, much } from "../../bookParts";
import { Wait } from "../../deviationParts";
import { percent } from "../../deductionParts";
import { ItemCard } from "./ItemCard";
import { boqText } from "./words";
import "./boq.css";
const filters = ["", "NEAR", "BEYOND", "NOT_STARTED"],
  signed = (bp) => (bp > 0 ? "+" : "") + (bp / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " %",
  many = 60;
// "Near the limit 84 %", "Beyond the limit +30.00 %".
export const ItemState = ({ i, t }) => (
  <span className="boqWord">
    <span className="siteState" data-word={i.word} data-tone={itemWordTones[i.word]}>
      {t(itemWords[i.word])}
    </span>{" "}
    {i.word === "NEAR" && <b>{percent(i.usedBp)}</b>}
    {i.word === "BEYOND" && i.limitBp !== null && <b>{signed(i.deviationBp)}</b>}
  </span>
);
// What is done against the quantity of the contract. The dark mark is the contract, the end
// of the bar is its deviation limit; the words beside it say the same.
export function DoneBar({ i, t }) {
  const end = 10000 + (i.limitBp ?? 0);
  return (
    <span
      className="varBar boqBar"
      role="img"
      data-tone={itemWordTones[i.word]}
      aria-label={`${percent(i.doneBp)} ${t("of the contract quantity is done")}`}
    >
      <span className="varFill" style={{ width: Math.min(100, (i.doneBp * 100) / end) + "%" }} />
      <span className="boqMark" style={{ insetInlineStart: 1000000 / end + "%" }} />
    </span>
  );
}
// Two steps of one item in a cell, so that every step stays on a tablet.
const Two = ({ figure, word, of, i, t }) => (
  <td className="bookNumber">
    {much(figure, i.unit)}
    <small>{t(word)}</small>
    <small>{much(of, i.unit)}</small>
  </td>
);
export default function Boq({ actor, go, route, scope, hasPath }) {
  const t = boqText(actor.language),
    project = scope && scope !== "all" ? scope : "all",
    [turn, refresh] = useState(0),
    { data, error } = useServerData(true, "bill/boq", "", { projectId: project }, String(turn), true),
    close = () => go(boqPath, "All", "", scope);
  return (
    <div className="sitePage bookPage cbPage varPage boqPage">
      <PageHeader
        title={t("BOQ billing")}
        parent={t("Client billing")}
        glyph={<Ruler />}
        t={t}
        back={() => go(hasPath("/bill/home") ? "/bill/home" : "/home", "All", "", scope)}
      />
      {!data ? (
        <Wait error={error} t={t} />
      ) : !data.contracts.length ? (
        <p className="siteCard siteNote" role="status">
          {t("No approved client contract in this project yet.")}
        </p>
      ) : (
        <div className="siteScroll siteList">
          {data.contracts.map((c) => (
            <Contract key={c.projectId} c={c} {...{ go, t }} open={(i) => go(boqPath, "All", i.id, c.projectId)} />
          ))}
        </div>
      )}
      {route.id && <ItemCard key={route.id} id={route.id} {...{ actor, go, close, t }} changed={() => refresh((n) => n + 1)} />}
    </div>
  );
}
function Contract({ c, go, open, t }) {
  const phone = usePhone(),
    [part, pick] = useState(""),
    [word, only] = useState(""),
    [all, more] = useState(false),
    inPart = c.items.filter((i) => !part || i.partId === part),
    count = (w) => inPart.filter((i) => i.word === w).length,
    list = inPart.filter((i) => !word || i.word === word),
    rows = all ? list : list.slice(0, many);
  if (!c.parts.length)
    return (
      <section className="siteCard" data-boq-project={c.projectId}>
        <DeskSection title={c.project} icon={Ruler}>
          <p className="siteNote" role="status">
            {t("No part of this contract is billed by the items of a BOQ.")}
          </p>
        </DeskSection>
      </section>
    );
  return (
    <section className="siteCard" data-boq-project={c.projectId}>
      <DeskSection title={c.project} icon={Ruler} count={inPart.length}>
        <p className="siteNote">
          {[c.contractNo, c.version.reference, c.version.number > 1 && t("Version") + " " + c.version.number].filter(Boolean).join(" · ")}
        </p>
        {c.parts.length > 1 && (
          <div className="boqParts">
            <DeskTabs label={t("Part of the contract")}>
              {[{ id: "", name: "All parts", count: c.items.length }, ...c.parts].map((p) => (
                <button key={p.id} type="button" aria-pressed={part === p.id} data-part={p.name} onClick={() => pick(p.id)}>
                  {t(p.name)} {p.count}
                </button>
              ))}
            </DeskTabs>
          </div>
        )}
        <div className="siteButtons varFilter">
          {filters.map((w) => (
            <button key={w} type="button" className="siteView" data-word-filter={w || "ALL"} aria-pressed={word === w} onClick={() => only(w)}>
              {w ? t(itemWords[w]) + " " + count(w) : t("All items")}
            </button>
          ))}
        </div>
        {c.unnamed > 0 && !part && (
          <p className="siteWarn" data-unnamed={c.unnamed}>
            {c.unnamed} {t("items have no part of the contract yet. Open the item and name it.")}
          </p>
        )}
        {!rows.length ? (
          <p className="siteNote" role="status">
            {t("No item here")}
          </p>
        ) : phone ? (
          <ul className="siteRows boqRows">
            {rows.map((i) => (
              <li key={i.id}>
                <button type="button" className="workRow sitePick deskRow" data-item={i.code} data-word={i.word} onClick={() => open(i)}>
                  <span>
                    <b>{[i.code, i.name].filter(Boolean).join(" · ")}</b>
                    <small>
                      {t("Contract")} {much(i.contractMilli, i.unit)}
                    </small>
                    <small>
                      {t("Executed")} {much(i.executedMilli, i.unit)}
                    </small>
                    <small>
                      {t("Balance")} {much(i.balanceMilli, i.unit)}
                    </small>
                    <DoneBar i={i} t={t} />
                    <ItemState i={i} t={t} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="rfiTable cbTable varTable boqTable">
            <table>
              <thead>
                <tr>
                  <th>{t("Item")}</th>
                  <th className="bookNumber">{t("Contract")}</th>
                  <th className="bookNumber">{t("Executed")}</th>
                  <th className="bookNumber">{t("Billed")}</th>
                  <th className="bookNumber">{t("Balance")}</th>
                  <th>{t("Status")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((i) => (
                  <tr key={i.id} data-item={i.code} data-word={i.word}>
                    <th scope="row">
                      <button type="button" className="rfiOpen" onClick={() => open(i)}>
                        {i.code}
                      </button>{" "}
                      {i.name}
                      <small>
                        {[i.ratePaise && money(i.ratePaise) + " / " + i.unit, i.source !== "BOQ" && t(itemSources[i.source]), i.replacedBy && t("Replaced by") + " " + i.replacedBy]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </th>
                    <td className="bookNumber">{much(i.contractMilli, i.unit)}</td>
                    <Two figure={i.executedMilli} word="In the book" of={i.approvedMilli} {...{ i, t }} />
                    <Two figure={i.billedMilli} word="Certified" of={i.certifiedMilli} {...{ i, t }} />
                    <td className="bookNumber" data-tone={i.balanceMilli < 0 ? "bad" : undefined}>
                      {much(i.balanceMilli, i.unit)}
                    </td>
                    <td>
                      <ItemState i={i} t={t} />
                      <DoneBar i={i} t={t} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.length > many && (
          <div className="siteButtons">
            <button type="button" className="siteView" onClick={() => more(!all)}>
              {all ? t("Show less") : t("Show all") + " " + list.length}
            </button>
          </div>
        )}
        {c.bills.length > 0 && (
          <ul className="bookDays boqBills">
            {c.bills.map((b) => (
              <li key={b.id} data-boq-bill={b.reference}>
                <span>
                  <button type="button" className="rfiOpen" onClick={() => go(billsPath, "All", b.id, c.projectId)}>
                    {b.reference}
                  </button>
                  <small>{t(b.sent ? "The last bill with the client" : "The next bill so far")}</small>
                  {b.parts.map((p) => (
                    <small key={p.name ?? ""}>
                      {t(p.name ?? "Without a part")} {money(p.amountPaise)}
                    </small>
                  ))}
                </span>
                <span className="bookFigure">
                  <b>{money(b.amountPaise)}</b>
                </span>
              </li>
            ))}
          </ul>
        )}
      </DeskSection>
    </section>
  );
}
