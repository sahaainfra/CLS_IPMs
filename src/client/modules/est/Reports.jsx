import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { Toolbar } from "../../platform/workdesk/PageHeader";
import { useState } from "react";
import { num, rupees } from "./common";
export function Comparison({ data, t }) {
  const [i, choose] = useState(1);
  const [now] = data.versions,
    before = data.versions[i];
  const old = new Map((before?.items || []).map((r) => [r.code, r]));
  const latest = new Map(now.items.map((r) => [r.code, r]));
  const rows = [...new Set([...old.keys(), ...latest.keys()])].flatMap(
    (code) => {
      const a = old.get(code),
        b = latest.get(code);
      if (a && b && JSON.stringify(a) === JSON.stringify(b)) return [];
      return [
        {
          name:
            [a?.wbs_code, b?.wbs_code].filter(Boolean).join(" → ") +
            " · " +
            code +
            " · " +
            (b || a).title,
          previous: a?.quantity ?? 0,
          current: b?.quantity ?? 0,
          unit: (b || a).unit,
          previousUnit: a?.unit,
          oldRate: a?.rate,
          newRate: b?.rate,
          change: !a ? "Added" : !b ? "Removed" : "Changed",
        },
      ];
    },
  );
  if (!before) return <p>{t("No earlier version")}</p>;
  return (
    <>
      <Delta
        rows={rows}
        t={t}
        compare={
          <label>
            {t("Compare with")}
            <select value={i} onChange={(e) => choose(Number(e.target.value))}>
              {data.versions.slice(1).map((r, j) => (
                <option value={j + 1} key={r.revision}>
                  {t("v")}
                  {r.revision}
                </option>
              ))}
            </select>
          </label>
        }
      />{" "}
      <div className="panel padBox">
        {[before, now].map((v) => (
          <p key={v.revision}>
            {t("v")}
            {v.revision} · {v.count} {t("Items")}{" "}
            {v.selling != null && rupees(v.selling)}
          </p>
        ))}
      </div>
    </>
  );
}
export function Delta({ rows, t, compare = null }) {
  const [filter, set] = useState("All");
  const choices = (
    <DeskTabs className="estTabs">
      {["All", "Added", "Removed", "Changed"].map((f) => (
        <button key={f} aria-pressed={filter === f} onClick={() => set(f)}>
          {t(f)} · {rows.filter((r) => f === "All" || f === r.change).length}
        </button>
      ))}
    </DeskTabs>
  );
  const selected = rows.filter((r) => filter === "All" || r.change === filter);
  return (
    <>
      {compare ? <Toolbar t={t} search={choices} filters={compare} /> : choices}

      {!selected.length && <p>{t("No matching records")}</p>}
      {selected.map((r, i) => (
        <article className="panel padBox estLine" key={i}>
          <div>
            <b>{r.name}</b>
            <p className="muted">
              {[r.project, r.sheet, t(r.change)].filter(Boolean).join(" · ")}
            </p>
          </div>
          <div>
            {num(r.previous / 1000)} {r.previousUnit || r.unit} →{" "}
            {num(r.current / 1000)} {r.unit}
            {(r.oldRate != null || r.newRate != null) && (
              <p>
                {r.oldRate != null ? rupees(r.oldRate) : "—"} →{" "}
                {r.newRate != null ? rupees(r.newRate) : "—"}
              </p>
            )}
          </div>
        </article>
      ))}
    </>
  );
}
export function Resources({ data, t }) {
  return (
    <>
      {!data.rows.length && !data.allocations?.length && (
        <p>{t("No matching records")}</p>
      )}
      {data.rows.map((r, i) => (
        <article key={i} className="panel padBox estLine">
          <b>{r.label}</b>
          <span>
            {num(r.quantity / 1000)} {r.unit}
            {r.amount != null && <p>{rupees(r.amount)}</p>}
          </span>
        </article>
      ))}
      {!!data.allocations?.length && (
        <section className="panel padBox stack">
          <h2>{t("Cost allocation")}</h2>
          {data.allocations.map((a) => (
            <div key={a.category} className="estLine">
              <span>{t(a.category)}</span>
              <b>{rupees(a.amount)}</b>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
export function Summary({ data, t }) {
  const max = Math.max(1, ...data.weights.map((l) => l.grams));
  return (
    <div className="panel padBox">
      <table data-no-cards="" className="estSummary">
        <thead>
          <tr>
            <th className="num">
              {t("Diameter")} ({t("mm")})
            </th>
            <th className="num">
              {t("Weight")} ({t("kg")})
            </th>
          </tr>
        </thead>
        <tbody>
          {data.weights.map((l) => (
            <tr key={l.diameter}>
              <th scope="row" className="num">
                {l.diameter}
              </th>
              <td className="num">
                <div className="estMeter">
                  <span style={{ width: (100 * l.grams) / max + "%" }} />
                </div>
                {num(l.grams / 1000)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th>{t("Total")}</th>
            <th className="num">{num(data.total / 1000)}</th>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
