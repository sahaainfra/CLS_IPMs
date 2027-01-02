// The safety aspects of a method statement: the HIRA that it stands on, with its hazards
// and permits, PPE, emergency and the responsible persons. The Safety Engineer checks them.
import { useState } from "react";
import { permitCodes } from "../../../shared/hse";
import { safetyParts } from "../../../shared/hseRisk";
import { hseText } from "../hse/words";
import { Facts } from "../site/deskParts";
export const MethodSafety = ({ safety: s, t: page }) => {
  const t = hseText(page.lang);
  return <>
    <Facts
      rows={[
        ["HIRA", s.hira.map((h) => h.reference + " · " + h.title).join(", ")],
        [t("Permits needed"), s.permits.map((c) => `${c} · ${t(permitCodes[c])}`).join(", ") || t("No permit needed")],
        ...Object.entries(safetyParts).map(([k, label]) => [t(label), s[k]]),
      ]}
    />
    <details className="qaLine">
      <summary>
        {t("Hazards and controls")} <small>{s.hazards.length}</small>
      </summary>
      <ul>
        {s.hazards.map((h) => (
          <li key={h.hazard}>
            <b>{h.hazard}</b> · {h.controls}
          </li>
        ))}
      </ul>
    </details>
  </>;
};
// Nothing chosen and nothing written: the statement has no safety aspects.
export const safetyBody = (v, hiraIds) =>
  hiraIds.length || Object.keys(safetyParts).some((k) => v["safety|" + k])
    ? { hiraIds, ...Object.fromEntries(Object.keys(safetyParts).map((k) => [k, v["safety|" + k] || null])) }
    : null;
export function SafetyFields({ form, asked, old, picked, pick, t: page }) {
  const t = hseText(page.lang),
    [words, say] = useState({ ppe: old?.ppe ?? "", emergency: old?.emergency ?? "", people: old?.people ?? "" }),
    take = (h, on) => {
      const next = on ? [...picked, h.id] : picked.filter((x) => x !== h.id);
      pick(next);
      // What the HIRA and the safety plan know is filled in, as long as nobody wrote there.
      const ppe = (ids) => [...new Set(form.hira.filter((x) => ids.includes(x.id)).flatMap((x) => x.ppe.map((p) => t(p))))].join(", ");
      say((now) => ({
        ...now,
        ppe: !now.ppe || now.ppe === ppe(picked) ? ppe(next) : now.ppe,
        emergency: now.emergency || (on ? form.emergency : ""),
      }));
    };
  return (
    <fieldset className="contractPick" data-safety-fields={asked ? "asked" : ""}>
      <legend>{t("Safety aspects")}</legend>
      {asked && <p role="note">{t("The contract asks for them before the statement goes to the client")}</p>}
      {!form.hira.length && <p>{t("No HIRA is approved yet")}</p>}
      {form.hira.map((h) => (
        <label key={h.id} className="qaCheck">
          <input type="checkbox" checked={picked.includes(h.id)} onChange={(e) => take(h, e.target.checked)} />
          {h.reference} · {h.title}
          {h.permits.length > 0 && ` · ${h.permits.join(", ")}`}
        </label>
      ))}
      {Object.entries(safetyParts).map(([k, label]) => (
        <label key={k}>
          {t(label)}
          <textarea name={"safety|" + k} rows={2} maxLength={2000} value={words[k]} onChange={(e) => say({ ...words, [k]: e.target.value })} />
        </label>
      ))}
    </fieldset>
  );
}
