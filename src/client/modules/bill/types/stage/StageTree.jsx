// The stage schedule in the table of the tender (ERP-148): the numbers of the tender, its %,
// the share of the item and of the part, the amount and what proves a stage. Every level has
// its total. A phone shows one level at a time.
import { useState } from "react";
import { ChevronDown, ChevronRight, ChevronUp, Plus } from "lucide-react";
import { evidenceKinds, pct } from "../../../../../shared/billStages";
import { usePhone } from "../../../../platform/workdesk/PageHeader";
import { money } from "../../bookParts";
import { bpOf } from "./draft";
// Two decimals, and up to four where a share is that small.
export const share = (n) =>
  n === null || n === undefined ? "—" : n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 }) + " %";
export const gapWords = ({ sum, need }, t) =>
  sum === need ? pct(sum) : `${pct(sum)}, ${(Math.abs(need - sum) / 100).toFixed(2)} ${t(sum < need ? "% missing" : "% over")}`;
const Sum = ({ r, t }) => (
  <b data-sum={r.sum} data-tone={r.gap ? "bad" : "good"}>
    {gapWords(r, t)}
  </b>
);
const Marks = ({ x, t }) => (
  <>
    {x.own && <span className="siteState">{t("Own line")}</span>} {x.ownOff && <span className="siteState">{t("Off")}</span>}
  </>
);
const proof = (x, t) => (x.leaf || x.ownOff ? (x.evidence ?? []).map((k) => t(evidenceKinds[k] ?? k)).join(" · ") : "");
const under = (x, { t, partClaim }) =>
  [
    x.wbs?.length ? x.wbs.join(", ") : "",
    x.note,
    x.leaf && x.proRata !== undefined && t(partClaim && x.proRata ? "Part payment allowed" : "Paid only when complete") + (partClaim && x.proRata && x.proRataUnit !== "%" ? " · " + x.proRataUnit : ""),
  ]
    .filter(Boolean)
    .join(" · ");
// The codes that are open first: all of a short schedule, the top of a long one.
const firstOpen = (lines) => new Set(lines.filter((x) => lines.length <= 70 || (x.depth < 1 && lines.length > 70)).map((x) => x.code));
/** @param {any} props */
export function StageTree({ lines, sum, part, partClaim, edit = null, t }) {
  const phone = usePhone(),
    [open, set] = useState(() => firstOpen(lines)),
    parents = new Set(lines.map((x) => x.parent).filter(Boolean)),
    shown = (x) => !x.parent || (open.has(x.parent) && shown(lines.find((y) => y.code === x.parent))),
    turn = (code) => set((now) => new Set(now.has(code) ? [...now].filter((c) => c !== code) : [...now, code]));
  if (phone) return <Level {...{ lines, sum, part, partClaim, parents, t }} />;
  const rows = [];
  // The total of a level stands behind its last line.
  const walk = (parent) => {
    for (const x of lines.filter((l) => (l.parent || "") === parent)) {
      rows.push(x);
      if (!parents.has(x.code) || !open.has(x.code)) continue;
      walk(x.code);
      if (x.total) rows.push({ totalOf: x });
    }
  };
  walk("");
  return (
    <>
      <div className="siteButtons">
        <button type="button" className="siteView" onClick={() => set(new Set(parents))}>
          {t("Open all")}
        </button>
        <button type="button" className="siteView" onClick={() => set(new Set())}>
          {t("Close all")}
        </button>
      </div>
      <div className="rfiTable cbTable stageTable" data-editing={!!edit}>
        <table>
          <thead>
            <tr>
              <th className="bookNumber">{t("S. No.")}</th>
              <th>{t("Activity")}</th>
              <th className="bookNumber">{t("Breakup %")}</th>
              <th className="bookNumber">{t("% of item")}</th>
              <th className="bookNumber">{t("Effective %")}</th>
              <th className="bookNumber">{t("Amount")}</th>
              <th>{edit ? t("On") : t("Evidence needed")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) =>
              x.totalOf ? (
                <tr key={"total-" + x.totalOf.code} className="stageTotal" data-total={x.totalOf.code}>
                  <th scope="row" colSpan={2}>
                    {x.totalOf.sno ?? x.totalOf.code} {t("Total")}{" "}
                    {edit && (
                      <button type="button" className="siteView" onClick={() => edit.add(x.totalOf)}>
                        <Plus size={14} aria-hidden="true" /> {t("Add a line here")}
                      </button>
                    )}
                  </th>
                  <td className="bookNumber stageGap">
                    <Sum r={x.totalOf.total} t={t} />
                  </td>
                  <td />
                  <td />
                  <td />
                  <td />
                </tr>
              ) : (
                <Row key={x.code} {...{ x, edit, partClaim, t }} group={parents.has(x.code)} isOpen={open.has(x.code)} turn={() => turn(x.code)} />
              ),
            )}
            {sum && (
              <tr className="stageTotal" data-total="">
                <th scope="row" colSpan={2}>
                  {part.name} {t("Total")}
                </th>
                <td className="bookNumber stageGap">
                  <Sum r={sum} t={t} />
                </td>
                <td />
                <td />
                <td className="bookNumber">{money(part.valuePaise)}</td>
                <td />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
function Row({ x, group, isOpen, turn, edit, partClaim, t }) {
  const Turn = isOpen ? ChevronDown : ChevronRight,
    note = under(x, { t, partClaim }),
    free = edit && !x.kept;
  return (
    <tr data-line={x.code} data-level={x.level ?? ""} data-off={x.off || undefined} data-group={group || undefined}>
      <td className="bookNumber stageNo">{x.sno ?? x.code}</td>
      <th scope="row" style={{ paddingInlineStart: 8 + x.depth * 14 }}>
        {group && (
          <button type="button" className="stageTurn" aria-expanded={isOpen} aria-label={t(isOpen ? "Close this level" : "Open this level") + " " + (x.sno ?? x.code) + " " + x.name} onClick={turn}>
            <Turn size={16} aria-hidden="true" />
          </button>
        )}
        <div className="stageText">
          {x.name}{" "}
          <Marks {...{ x, t }} />
          {(note || x.annexure) && <small>{[["BLOCK", "SUBTYPE", "GROUP"].includes(x.level) && x.annexure && t("Annexure no.") + " " + x.annexure, note].filter(Boolean).join(" · ")}</small>}
          <small className="stageProof">{proof(x, t)}</small>
          {free && !group && !x.fresh && (
            <button type="button" className="siteView" onClick={() => edit.open(x)}>
              {t("Evidence needed")}
            </button>
          )}
          {x.claimedBp > 0 && (
            <small>
              {t("In a bill")} {pct(x.claimedBp)}
            </small>
          )}
        </div>
      </th>
      <td className="bookNumber">
        {free && !x.off && !x.fresh ? (
          <input
            className="stagePct"
            inputMode="decimal"
            aria-label={t("Breakup %") + " " + (x.sno ?? x.code) + " " + x.name}
            defaultValue={(x.givenBp / 100).toFixed(2)}
            onChange={(e) => {
              const bp = bpOf(e.target.value);
              e.target.setAttribute("aria-invalid", String(!bp || bp > 10000));
              if (bp && bp <= 10000) edit.change(x.code, { givenBp: bp });
            }}
          />
        ) : (
          pct(x.givenBp)
        )}
        {group && x.total?.within && x.total.gap && (
          <small data-tone="bad" data-gap={x.code}>
            {gapWords(x.total, t)}
          </small>
        )}
      </td>
      <td className="bookNumber">{share(x.itemPct)}</td>
      <td className="bookNumber">{share(x.effectivePct)}</td>
      <td className="bookNumber">{money(x.amountPaise)}</td>
      <td>
        {!edit ? (
          proof(x, t)
        ) : x.fresh ? (
          <button type="button" className="siteView" onClick={() => edit.drop(x.code)}>
            {t("Remove")}
          </button>
        ) : (
          <label className="stageOn">
            <input
              type="checkbox"
              role="switch"
              disabled={!free}
              checked={!x.ownOff}
              aria-label={t("Line on") + " " + (x.sno ?? x.code) + " " + x.name}
              onChange={(e) => edit.change(x.code, { active: e.target.checked })}
            />
          </label>
        )}
      </td>
    </tr>
  );
}
function Level({ lines, sum, part, partClaim, parents, t }) {
  const [at, go] = useState(""),
    line = lines.find((x) => x.code === at),
    total = line ? line.total : sum;
  return (
    <div className="stageLevel" data-at={at}>
      <div className="stageHere">
        <b>{line ? [line.sno ?? line.code, line.name].join(" · ") : part.name}</b>
        <span>{money(line ? line.amountPaise : part.valuePaise)}</span>
        {line && (
          <button type="button" className="siteView" onClick={() => go(line.parent || "")}>
            <ChevronUp size={15} aria-hidden="true" /> {t("Up one level")}
          </button>
        )}
      </div>
      <ul className="siteRows stageRows">
        {lines
          .filter((x) => (x.parent || "") === at)
          .map((x) => {
            const body = (
              <>
                <span>
                  <b>{[x.sno ?? x.code, x.name].join(" · ")}</b>
                  <small>
                    {pct(x.givenBp)} · {money(x.amountPaise)}
                  </small>
                  {under(x, { t, partClaim }) && <small>{under(x, { t, partClaim })}</small>}
                  {proof(x, t) && <small>{proof(x, t)}</small>}
                  <Marks {...{ x, t }} />
                </span>
                {parents.has(x.code) && <ChevronRight size={18} aria-hidden="true" />}
              </>
            );
            return (
              <li key={x.code}>
                {parents.has(x.code) ? (
                  <button type="button" className="workRow sitePick deskRow" data-line={x.code} onClick={() => go(x.code)}>
                    {body}
                  </button>
                ) : (
                  <div className="workRow deskRow stagePlain" data-line={x.code} data-off={x.off || undefined}>
                    {body}
                  </div>
                )}
              </li>
            );
          })}
      </ul>
      {total && (
        <p className="stageSum" data-total={at}>
          <span>{t("Total")}</span>
          <Sum r={total} t={t} />
        </p>
      )}
    </div>
  );
}
