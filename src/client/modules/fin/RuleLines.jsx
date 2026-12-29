import { Plus, X } from "lucide-react";
import { useState } from "react";
import {
  accountSources,
  figureLabels,
  sides,
} from "../../../shared/finPostings";
import "./postings.css";
// The lines of a posting rule: read in a record and in the list of the rules,
// written in the form of a change request.
export function RuleLineList({ lines, t }) {
  return (
    <ul className="postLines">
      {lines.map((l, i) => (
        <li key={i} data-side={l.side}>
          <b>{t(sides[l.side])}</b>
          <span>
            {l.account} {t(l.name)}
            {l.by && <small>{t(accountSources[l.by])}</small>}
          </span>
          <span>{t(figureLabels[l.figure])}</span>
        </li>
      ))}
    </ul>
  );
}
export function RuleLines({ row, t }) {
  if (!row.lines) return null;
  return (
    <section className="panel padBox">
      <h2>{t("Lines")}</h2>
      <RuleLineList lines={row.ruleLines} t={t} />
    </section>
  );
}
const empty = { side: "DR", account: "", figure: "amount" };
export function LinesField({ field, initial, accounts, t }) {
  const [lines, set] = useState(
      initial?.length ? initial : [empty, { ...empty, side: "CR" }],
    ),
    change = (i, values) =>
      set(lines.map((l, n) => (n === i ? { ...l, ...values } : l))),
    pick = (i, key, label, choices) => (
      <label>
        {t(label)}
        <select
          value={lines[i][key] ?? ""}
          required={key !== "by"}
          onChange={(e) => change(i, { [key]: e.target.value || undefined })}
        >
          {(key === "by" || !lines[i][key]) && (
            <option value="">
              {t(key === "by" ? "This account" : "Choose")}
            </option>
          )}
          {choices.map(([v, word]) => (
            <option key={v} value={v}>
              {t(word)}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <fieldset className="wide postEdit">
      <legend>{t(field.label)}</legend>
      <input
        type="hidden"
        name={field.name}
        value={JSON.stringify(lines)}
        readOnly
      />
      {lines.map((l, i) => (
        <div key={i}>
          {pick(i, "side", "Side", Object.entries(sides))}
          {pick(i, "account", "Account", accounts)}
          {pick(i, "by", "Account from", Object.entries(accountSources))}
          {pick(i, "figure", "Figure", Object.entries(figureLabels))}
          <label className="finCheck">
            <input
              type="checkbox"
              checked={!!l.party}
              onChange={(e) =>
                change(i, { party: e.target.checked || undefined })
              }
            />
            {t("Party needed")}
          </label>
          <button
            type="button"
            aria-label={t("Remove line") + " " + (i + 1)}
            disabled={lines.length < 3}
            onClick={() => set(lines.filter((_, n) => n !== i))}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => set([...lines, { ...empty }])}>
        <Plus size={16} aria-hidden="true" /> {t("Add line")}
      </button>
    </fieldset>
  );
}
