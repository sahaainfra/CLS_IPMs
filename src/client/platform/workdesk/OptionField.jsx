import { Plus, X } from "lucide-react";
import { useId } from "react";
// The field of an option, drawn from its unit (src/shared/optionKinds.js). An
// option with parts has one field for each part.
const numbers = {
  PERCENT: ["Per cent", 0, 100],
  DAYS: ["Days", 0, 30],
  HOURS: ["Hours", 0, 72],
  MINUTES: ["Time in minutes", 1, 1440],
  METRES: ["Distance in metres", 0, 10000],
  DEGREES: ["Degrees °C", -20, 60],
  COUNT: ["Number", 0, 100],
};
/** @param {{option:any, value:any, set:(v:any)=>void, t:(k:string)=>string, label?:string}} props */
export function OptionField({ option: o, value, set, t, label }) {
  const id = useId();
  if (o.parts)
    return (
      <div className="optParts">
        {o.parts.map((p) => (
          <OptionField
            key={p.key}
            option={p}
            value={value[p.key]}
            set={(v) => set({ ...value, [p.key]: v })}
            label={p.label}
            t={t}
          />
        ))}
      </div>
    );
  if (o.unit === "SWITCH" || o.unit === "CHOICE") {
    const choices = o.choices ?? { on: "On", off: "Off" };
    return (
      <label>
        {t(label ?? "Value")}
        <select
          value={o.choices ? value : value ? "on" : "off"}
          onChange={(e) =>
            set(o.choices ? e.target.value : e.target.value === "on")
          }
        >
          {Object.entries(choices).map(([k, words]) => (
            <option key={k} value={k}>
              {t(words)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (o.unit === "TIME")
    return (
      <label>
        {t(label ?? "Time")}
        <input
          type="time"
          required
          value={value}
          onChange={(e) => set(e.target.value)}
        />
      </label>
    );
  if (o.unit === "NAME")
    return (
      <label>
        {t(label)}
        <input
          required
          maxLength={80}
          value={value}
          onChange={(e) => set(e.target.value)}
        />
      </label>
    );
  if (o.unit === "NAMES")
    return (
      <label>
        {t(label ?? "One in each line")}
        <textarea
          rows={4}
          defaultValue={value.join("\n")}
          onChange={(e) =>
            set([
              ...new Set(
                e.target.value
                  .split("\n")
                  .map((x) => x.trim())
                  .filter(Boolean),
              ),
            ])
          }
        />
      </label>
    );
  if (o.unit === "PICKS")
    return (
      <fieldset className="optPicks">
        <legend>{t(label ?? o.pick ?? "Days")}</legend>
        {o.from.map((x) => (
          <label key={x}>
            <input
              type="checkbox"
              checked={value.includes(x)}
              onChange={(e) =>
                set(
                  o.from.filter((y) =>
                    y === x ? e.target.checked : value.includes(y),
                  ),
                )
              }
            />
            {o.names ? `${x} · ${t(o.names[x])}` : x}
          </label>
        ))}
      </fieldset>
    );
  if (o.unit === "ROWS") {
    const first = () =>
      Object.fromEntries(
        o.columns.map((c) => [c.key, c.unit === "NAME" ? "" : (c.least ?? 0)]),
      );
    return (
      <fieldset className="optRows" aria-labelledby={id}>
        <legend id={id}>{t(label ?? "Rows")}</legend>
        {value.map((row, n) => (
          <div className="optRow" key={n}>
            {o.columns.map((c) => (
              <OptionField
                key={c.key}
                option={c}
                value={row[c.key]}
                set={(v) =>
                  set(value.map((x, i) => (i === n ? { ...x, [c.key]: v } : x)))
                }
                label={c.label}
                t={t}
              />
            ))}
            <button
              type="button"
              aria-label={t("Remove") + " " + (n + 1)}
              onClick={() => set(value.filter((_, i) => i !== n))}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        ))}
        <button type="button" onClick={() => set([...value, first()])}>
          <Plus size={16} aria-hidden="true" />
          {t("Add row")}
        </button>
      </fieldset>
    );
  }
  const [name, least, most] = numbers[o.unit];
  return (
    <label>
      {t(label ?? name)}
      <input
        type="number"
        inputMode="numeric"
        min={o.least ?? least}
        max={o.most ?? most}
        step="1"
        required
        value={value ?? ""}
        onChange={(e) =>
          set(e.target.value === "" ? null : Number(e.target.value))
        }
      />
    </label>
  );
}
