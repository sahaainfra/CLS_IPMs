import { useRef, useState } from "react";
import { api } from "../../platform/api/client";
import { todayIST } from "../../../shared/today";
import { LinesField } from "./RuleLines";
// A form of a change request. Nothing is saved here: the server checks the
// values, keeps them in the request and sends it for approval.
const read = {
  check: (form, name) => form.has(name),
  lines: (form, name) => JSON.parse(form.get(name)),
  many: (form, name) => form.getAll(name),
  percent: (form, name) => {
    const v = form.get(name);
    return v === "" ? null : Math.round(Number(v) * 1000);
  },
  money: (form, name) => {
    const v = form.get(name);
    return v === "" ? null : Math.round(Number(v) * 100);
  },
  number: (form, name) => {
    const v = form.get(name);
    return v === "" ? null : Number(v);
  },
};
const start = {
  percent: (v) => (v == null ? "" : v / 1000),
  money: (v) => (v == null ? "" : v / 100),
};
export function readForm(fields, form) {
  return Object.fromEntries(
    fields
      .map((f) => [
        f.name,
        (read[f.type] ?? ((x, n) => String(x.get(n) ?? "").trim()))(
          form,
          f.name,
        ),
      ])
      .filter(([name, value]) => {
        const f = fields.find((x) => x.name === name);
        return !(f.omit && (value === "" || value === null));
      }),
  );
}
export function Field({ field: f, value, options, t }) {
  const initial = value ?? f.initial;
  if (f.type === "check")
    return (
      <label className="finCheck">
        <input type="checkbox" name={f.name} defaultChecked={!!initial} />
        {t(f.label)}
      </label>
    );
  if (f.type === "many")
    return (
      <fieldset className="wide">
        <legend>{t(f.label)}</legend>
        {options.map(([v, label]) => (
          <label className="finCheck" key={v}>
            <input
              type="checkbox"
              name={f.name}
              value={v}
              defaultChecked={(initial ?? []).includes(v)}
            />
            {t(label)}
          </label>
        ))}
      </fieldset>
    );
  if (f.type === "lines")
    return <LinesField field={f} initial={initial} accounts={options} t={t} />;
  if (f.type === "select")
    return (
      <label>
        {t(f.label)}
        <select
          name={f.name}
          required={!f.optional}
          defaultValue={initial ?? ""}
        >
          {initial === undefined || initial === "" || f.optional ? (
            <option value="">{t("Choose")}</option>
          ) : null}
          {options.map(([v, label]) => (
            <option key={v} value={v}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
    );
  const numeric = ["percent", "money", "number"].includes(f.type);
  return (
    <label className={f.wide ? "wide" : undefined}>
      {t(f.label)}
      <input
        name={f.name}
        type={numeric ? "number" : (f.type ?? "text")}
        step={
          { percent: "0.001", money: "0.01", number: "1" }[f.type] ?? undefined
        }
        min={numeric ? 0 : undefined}
        inputMode={numeric ? "decimal" : undefined}
        pattern={f.pattern}
        maxLength={
          f.maxLength ?? (numeric || f.type === "date" ? undefined : 300)
        }
        required={!f.optional}
        autoComplete="off"
        defaultValue={(start[f.type] ?? ((v) => v ?? ""))(initial)}
      />
    </label>
  );
}
export function ProposeForm({
  form,
  row,
  refs,
  t,
  start: first,
  done,
  cancel,
}) {
  // Some masters hold their own first day among their values.
  const dated = form.fields.some((f) => f.type === "date");
  const [busy, lock] = useState(false),
    [error, fail] = useState("");
  const [name, naming] = useState("");
  const request = useRef(null);
  const values = row && form.values ? form.values(row) : (first ?? {});
  async function submit(e) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const body = {
      reason: String(data.get("reason")).trim(),
      items: form.items(readForm(form.fields, data), row, refs),
      ...(data.get("effectiveFrom") &&
        !dated && { effectiveFrom: data.get("effectiveFrom") }),
    };
    // The same values sent again are the same request.
    const signature = JSON.stringify(body);
    if (request.current?.signature !== signature)
      request.current = { signature, key: crypto.randomUUID() };
    lock(true);
    fail("");
    try {
      const change = await api("fin/changes", {
        method: "POST",
        body,
        key: request.current.key,
      });
      done(change, body.items[0].key);
    } catch (x) {
      fail(x.message);
      lock(false);
    }
  }
  return (
    <form
      className="panel padBox fields finForm"
      onSubmit={submit}
      onChange={(e) => e.target.name === "name" && naming(e.target.value)}
    >
      {form.fields.map((f) => (
        <Field
          key={f.name}
          field={f}
          value={values[f.name]}
          options={f.options?.(refs, row) ?? []}
          t={t}
        />
      ))}
      {form.Hint && <form.Hint name={name} t={t} />}
      {!dated && (
        <label>
          {t("Starts on")}
          <input name="effectiveFrom" type="date" min={todayIST()} />
          <small>{t("Empty: the day of the approval")}</small>
        </label>
      )}
      <label className="wide">
        {t("Reason")}
        <textarea name="reason" required maxLength={500} rows={2} />
      </label>
      <p className="wide muted">
        {t("Finance checks the change and the CFO approves it.")}
      </p>
      {error && <p role="alert">{t(error)}</p>}
      <div className="wide finButtons">
        <button type="button" onClick={cancel}>
          {t("Cancel")}
        </button>
        <button className="primary" disabled={busy}>
          {t("Send for approval")}
        </button>
      </div>
    </form>
  );
}
