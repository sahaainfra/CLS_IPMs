import { FileText, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { priceCycles, priceValues } from "../../../shared/billPrice";
import { checkLevels } from "../../../shared/billOptions";
import {
  chainWords,
  ownFields,
  registerRules,
  termCards,
} from "../../../shared/billTerms";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { useSend } from "../proc/parts";
import { WhatChanges } from "./Terms";
// The terms that Step 11 has no field for, entered into a draft version. What
// Step 11 holds is not in this form. Every value is checked on the server.
const number = (v) => (v === "" || v == null ? null : Number(v)),
  // 2.5 % is 250 hundredths, ₹50,00,000 is 50,00,00,000 paise.
  hundredths = (v) => (v === "" || v == null ? null : Math.round(Number(v) * 100)),
  shown = (n) => (n == null ? "" : String(n / 100));
// What the server keeps, from what the fields of the form hold.
/** @type {Record<string, (v: any) => any>} */
const read = {
  DAY: number,
  DAYS: number,
  PERCENT: hundredths,
  MONEY: hundredths,
  YESNO: (v) => (v === "" || v == null ? null : v === "yes"),
  TEXT: (v) => (v ?? "").trim() || null,
  SAC: (v) => (v ?? "").trim() || null,
  REGISTERS: (v) => v || null,
  SHARES: (v) =>
    Object.values(v ?? {}).some((x) => x !== "")
      ? Object.fromEntries(Object.keys(checkLevels).map((k) => [k, Number(v[k] || 0)]))
      : null,
  CHAIN: (v) =>
    v.length
      ? v.map(({ by, word, partId, part }) => ({
          by,
          word,
          ...(partId ? { partId } : part ? { part } : {}),
        }))
      : null,
  COMPONENTS: (v) =>
    v.length
      ? v.map((r) => ({ name: r.name, bp: hundredths(r.percent) ?? 0, ...(r.index?.trim() && { index: r.index.trim() }) }))
      : null,
  PRICE_CYCLE: (v) => v || null,
  PRICE_VALUE: (v) => v || null,
  PARTS: (v) => (v.length ? v.map(({ partId, part }) => ({ partId, part })) : null),
  NORMS: (v) =>
    v.length ? v.map((r) => ({ code: r.code.trim(), material: r.material, milli: Math.round(Number(r.each) * 1000) })) : null,
  STOCK_MATERIALS: (v) =>
    v.length ? v.map(({ material, itemId, code, name }) => ({ material, itemId, code, name })) : null,
  ITEMS: (v) => (v.length ? v.map(({ itemId, code, name }) => ({ itemId, code, name })) : null),
  PART_MONEY: (v) => {
    const rows = Object.entries(v ?? {})
      .filter(([, rupees]) => rupees !== "")
      .map(([partId, rupees]) => ({ partId, paise: hundredths(rupees) }));
    return rows.length ? rows : null;
  },
};
/** @type {Record<string, (v: any) => any>} */
const start = {
  DAY: (v) => v ?? "",
  DAYS: (v) => v ?? "",
  PERCENT: shown,
  MONEY: shown,
  YESNO: (v) => (v == null ? "" : v ? "yes" : "no"),
  TEXT: (v) => v ?? "",
  SAC: (v) => v ?? "",
  REGISTERS: (v) => v ?? "",
  SHARES: (v) => Object.fromEntries(Object.keys(checkLevels).map((k) => [k, v?.[k] ?? ""])),
  CHAIN: (v) =>
    (v ?? []).map((r, i) => ({
      ...r,
      word: r.word ?? (r.step === "RECOMMENDED" ? "recommends" : "certifies"),
      row: i,
    })),
  COMPONENTS: (v) => (v ?? []).map((r, i) => ({ name: r.name, percent: shown(r.bp), index: r.index ?? "", row: i })),
  PRICE_CYCLE: (v) => v ?? "",
  PRICE_VALUE: (v) => v ?? "",
  PARTS: (v) => v ?? [],
  NORMS: (v) => (v ?? []).map((r, i) => ({ code: r.code, material: r.material, each: String(r.milli / 1000), row: i })),
  STOCK_MATERIALS: (v) => (v ?? []).map((r, i) => ({ ...r, row: i })),
  ITEMS: (v) => (v ?? []).map((r, i) => ({ ...r, row: i })),
  PART_MONEY: (v) => Object.fromEntries((v ?? []).map((r) => [r.partId, shown(r.paise)])),
};
let lastRow = 1000;
export default function TermForm({ d, fresh, t, done, close }) {
  const { busy, send, error } = useSend("bill/", t),
    // A field of parts needs more than one, a field of materials a limit in the contract.
    fields = ownFields.filter((f) =>
      ["PART_MONEY", "PARTS"].includes(f.kind)
        ? d.parts.length > 1
        : !["NORMS", "STOCK_MATERIALS"].includes(f.kind) || d.limited.length > 0,
    ),
    [form, set] = useState(() =>
      Object.fromEntries(fields.map((f) => [f.key, start[f.kind](d.values[f.key])])),
    ),
    [note, explain] = useState(fresh ? "" : d.version.note),
    put = (key, value) => set((old) => ({ ...old, [key]: value })),
    changes = Object.fromEntries(
      fields
        .map((f) => [f.key, read[f.kind](form[f.key])])
        .filter(([key, value]) => !alike(value, d.values[key])),
    ),
    save = (more, q) =>
      send(
        "terms",
        "PUT",
        {
          contractId: d.contractId,
          ...(fresh ? { newVersion: true } : { rowVersion: d.version.rowVersion }),
          note,
          changes,
          ...more,
        },
        (next) => done(next, q),
      );
  return (
    <form
      className="billForm termForm"
      onSubmit={(e) => {
        e.preventDefault();
        save({ submit: true }, "approval");
      }}
    >
      {!fresh && <WhatChanges {...{ d, t }} />}
      <p className="billStep">
        {t("Only the terms that Step 11 has no field for are entered here. A new version counts after it is approved, and bills that went out keep theirs.")}
      </p>
      <div className="billGrid termGrid">
        {Object.entries(termCards)
          .map(([card, title]) => ({ card, title, list: fields.filter((f) => f.card === card) }))
          .filter(({ list }) => list.length)
          .map(({ card, title, list }) => (
            <section key={card} className="billCard" data-card={card}>
              <DeskSection title={t(title)} icon={FileText}>
                <div className="termFields">
                  {list.map((f) => (
                    <Field
                      key={f.key}
                      {...{ f, t, parts: d.parts, items: d.stockItems ?? [], materials: d.limited, value: form[f.key] }}
                      put={(value) => put(f.key, value)}
                    />
                  ))}
                </div>
              </DeskSection>
            </section>
          ))}
      </div>
      <label>
        {t("Why, and where it stands")}
        <textarea
          name="note"
          rows={2}
          required
          minLength={5}
          maxLength={300}
          value={note}
          onChange={(e) => explain(e.target.value)}
        />
      </label>
      {error}
      <div className="billActs termActs">
        {!fresh && d.version.state === "DRAFT" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              send("terms", "PUT", { contractId: d.contractId, drop: true }, (next) => done(next))
            }
          >
            {t("Drop the draft")}
          </button>
        ) : (
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={(e) => {
            if (e.currentTarget.form.reportValidity()) save({}, "");
          }}
        >
          {t("Save the draft")}
        </button>
        <button className="primary" disabled={busy}>
          {t("Submit for approval")}
        </button>
      </div>
    </form>
  );
}
// The server adds the step and the name of a part to what the form sends.
function alike(a, b) {
  const plain = (v) =>
    JSON.stringify(
      v ?? null,
      (key, x) => (key === "step" || (key === "part" && x !== undefined) ? undefined : x),
    );
  return plain(a) === plain(b);
}
function Field({ f, value, put, parts, items, materials, t }) {
  const input = (more) => (
    <label data-field={f.key}>
      <span>
        {t(f.label)}
        {more.unit && " (" + more.unit + ")"}
      </span>
      <input value={value} onChange={(e) => put(e.target.value)} {...more} unit={undefined} />
    </label>
  );
  const choice = (options) => (
    <label data-field={f.key}>
      <span>{t(f.label)}</span>
      <select value={value} onChange={(e) => put(e.target.value)}>
        <option value="">{t("Not entered yet")}</option>
        {options.map(([key, name]) => (
          <option key={key} value={key}>
            {t(name)}
          </option>
        ))}
      </select>
    </label>
  );
  /** @type {{type: string, inputMode: "decimal", min: string, step: string}} */
  const digits = { type: "number", inputMode: "decimal", min: "0", step: "0.01" };
  switch (f.kind) {
    case "DAY":
      return input({ type: "number", inputMode: "numeric", min: "1", max: "31", step: "1", unit: t("31: the last day") });
    case "DAYS":
      return input({ type: "number", inputMode: "numeric", min: "1", max: "365", step: "1", unit: t("days") });
    case "PERCENT":
      return input({ ...digits, max: "100", unit: "%" });
    case "MONEY":
      return input({ ...digits, min: "0.01", unit: "₹" });
    case "SAC":
      return input({ inputMode: "numeric", pattern: "99[0-9]{2,4}", maxLength: 6 });
    case "TEXT":
      return input({ maxLength: f.most });
    case "YESNO":
      return choice([
        ["yes", "Yes"],
        ["no", "No"],
      ]);
    case "REGISTERS":
      return choice(Object.entries(registerRules));
    case "SHARES":
      return (
        <fieldset data-field={f.key}>
          <legend>{t(f.label)} (%)</legend>
          <div className="termThree">
            {Object.entries(checkLevels).map(([key, name]) => (
              <label key={key}>
                <span>{t(name)}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="100"
                  step="1"
                  value={value[key]}
                  onChange={(e) => put({ ...value, [key]: e.target.value })}
                />
              </label>
            ))}
          </div>
        </fieldset>
      );
    case "PART_MONEY":
      return (
        <fieldset data-field={f.key}>
          <legend>{t(f.label)} (₹)</legend>
          <div className="billPairs">
            {parts.map((p) => (
              <label key={p.id}>
                <span>{p.name}</span>
                <input
                  {...digits}
                  min="0.01"
                  value={value[p.id] ?? ""}
                  onChange={(e) => put({ ...value, [p.id]: e.target.value })}
                />
              </label>
            ))}
          </div>
        </fieldset>
      );
    case "COMPONENTS":
      return (
        <Rows
          {...{ f, value, put, t }}
          fresh={{ name: "", percent: "", index: "" }}
          add="Add a share"
          cells={(r, change) => (
            <>
              <input
                aria-label={t("Material or labour")}
                required
                maxLength={60}
                value={r.name}
                onChange={(e) => change({ name: e.target.value })}
              />
              <input
                aria-label={t("Share") + " (%)"}
                className="termSmall"
                {...digits}
                max="100"
                required
                value={r.percent}
                onChange={(e) => change({ percent: e.target.value })}
              />
              <input
                aria-label={t("Index it follows")}
                placeholder={t("Index it follows")}
                maxLength={120}
                value={r.index}
                onChange={(e) => change({ index: e.target.value })}
              />
            </>
          )}
        />
      );
    case "PRICE_CYCLE":
      return choice(Object.entries(priceCycles));
    case "PRICE_VALUE":
      return choice(Object.entries(priceValues));
    case "PARTS":
      return (
        <fieldset data-field={f.key}>
          <legend>{t(f.label)}</legend>
          {parts.map((p) => (
            <label key={p.id} className="termTick">
              <input
                type="checkbox"
                checked={value.some((x) => x.partId === p.id)}
                onChange={(e) =>
                  put(e.target.checked ? [...value, { partId: p.id, part: p.name }] : value.filter((x) => x.partId !== p.id))
                }
              />
              {p.name}
            </label>
          ))}
        </fieldset>
      );
    case "NORMS":
      return (
        <Rows
          {...{ f, value, put, t }}
          fresh={{ code: "", material: materials[0], each: "" }}
          add="Add an item"
          cells={(r, change) => (
            <>
              <input
                aria-label={t("Number of the item")}
                placeholder={t("Number of the item")}
                required
                maxLength={60}
                value={r.code}
                onChange={(e) => change({ code: e.target.value })}
              />
              <MaterialOf {...{ r, change, materials, t }} />
              <input
                aria-label={t("Quantity in one unit")}
                className="termSmall"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.001"
                required
                value={r.each}
                onChange={(e) => change({ each: e.target.value })}
              />
            </>
          )}
        />
      );
    case "STOCK_MATERIALS":
      return (
        <Rows
          {...{ f, value, put, t }}
          fresh={{ material: materials[0], itemId: "" }}
          add="Add a stock item"
          cells={(r, change) => (
            <>
              <MaterialOf {...{ r, change, materials, t }} />
              <ItemOf {...{ r, change, items, value, t }} />
            </>
          )}
        />
      );
    case "ITEMS":
      return (
        <Rows
          {...{ f, value, put, t }}
          fresh={{ itemId: "" }}
          add="Add a material"
          cells={(r, change) => (
<ItemOf {...{ r, change, items, value, t }} />
          )}
        />
      );
    case "CHAIN":
      return (
        <Rows
          {...{ f, value, put, t }}
          fresh={{ by: "", word: "certifies" }}
          add="Add a person of the client"
          cells={(r, change) => (
            <>
              <input
                aria-label={t("Who, for the client")}
                required
                maxLength={120}
                value={r.by}
                onChange={(e) => change({ by: e.target.value })}
              />
              <select
                aria-label={t("What they do")}
                value={r.word}
                onChange={(e) => change({ word: e.target.value })}
              >
                {Object.keys(chainWords).map((word) => (
                  <option key={word} value={word}>
                    {t(word)}
                  </option>
                ))}
              </select>
              {parts.length > 1 && (
                <select
                  aria-label={t("Part of the contract")}
                  value={r.partId ?? ""}
                  onChange={(e) =>
                    change({ partId: e.target.value || undefined, part: undefined })
                  }
                >
                  <option value="">{r.part && !r.partId ? r.part : t("All parts")}</option>
                  {parts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
        />
      );
    default:
      return null;
  }
}
const MaterialOf = ({ r, change, materials, t }) => (
  <select aria-label={t("Material of the contract")} value={r.material} onChange={(e) => change({ material: e.target.value })}>
    {materials.map((m) => (
      <option key={m}>{m}</option>
    ))}
  </select>
);
const ItemOf = ({ r, change, items, value, t }) => (
  <select
    aria-label={t("Material")}
    required
    value={r.itemId}
    onChange={(e) => {
      const item = items.find((i) => i.id === e.target.value);
      change({ itemId: item?.id ?? "", code: item?.code, name: item?.name });
    }}
  >
    <option value="">{t("Choose")}</option>
    {items.map((i) => (
      <option key={i.id} value={i.id} disabled={value.some((x) => x !== r && x.itemId === i.id)}>
        {i.name}
      </option>
    ))}
  </select>
);
// Lines that a person adds and takes out.
function Rows({ f, value, put, fresh, add, cells, t }) {
  return (
    <fieldset data-field={f.key}>
      <legend>{t(f.label)}</legend>
      {value.map((r, i) => (
        <div key={r.row} className="termLine">
          {cells(r, (more) => put(value.map((x, j) => (j === i ? { ...x, ...more } : x))))}
          <button
            type="button"
            className="iconButton"
            aria-label={t("Remove") + " " + (i + 1)}
            onClick={() => put(value.filter((x, j) => j !== i))}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
      <button type="button" className="termAdd" onClick={() => put([...value, { ...fresh, row: ++lastRow }])}>
        <Plus size={16} aria-hidden="true" />
        {t(add)}
      </button>
    </fieldset>
  );
}
