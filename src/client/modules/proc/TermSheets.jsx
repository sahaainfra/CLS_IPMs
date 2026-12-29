import { useState } from "react";
import { blanksOf, ownText, placeholders, termCategories, termsPath } from "../../../shared/orderTerms";
import { useServerData } from "../../platform/shell/useNavigation";
import { Overlay } from "../../platform/shell/ShellParts";
import { ApiState } from "../../platform/workdesk/ApiState";
const library = termsPath.slice(1);
// The value of a percentage field in hundredths, and an empty field as none.
export const hundredths = (text) =>
  String(text).trim() === "" ? null : Math.round(Number(text) * 100);
export const months = (text) =>
  String(text).trim() === "" ? null : Number(text);
export const shown = (v, unit = 1) =>
  v === null || v === undefined ? "" : String(v / unit);
export function Foot({ close, busy, label, t }) {
  return (
    <div className="termsActs">
      <button type="button" onClick={close}>
        {t("Close")}
      </button>
      <button className="primary" disabled={busy}>
        {t(label)}
      </button>
    </div>
  );
}
export const Blanks = ({ t, only = undefined }) => (
  <small className="termsBlanks">
    {t("Blanks that the order fills")}:{" "}
    {(only ?? Object.keys(placeholders)).map((k) => (
      <span key={k}>
        <code>{"{{" + k + "}}"}</code> {t(placeholders[k])}
      </span>
    ))}
  </small>
);
const Reason = ({ t }) => (
  <label>
    {t("Reason")}
    <textarea name="reason" rows={2} minLength={10} maxLength={500} required />
  </label>
);
const read = (e) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};
export function SwitchOff({ clause, busy, error, save, close, t }) {
  return (
    <Overlay title={t("Switch off a clause")} close={close} t={t}>
      <form
        className="termsForm"
        onSubmit={(e) =>
          save({
            action: "switch",
            id: clause.id,
            version: clause.version,
            included: false,
            reason: read(e).reason,
          })
        }
      >
        <p>
          <b>
            {clause.no} {clause.title}
          </b>
          <small>{clause.printed}</small>
        </p>
        <Reason t={t} />
        {error}
        <Foot {...{ close, busy, t }} label="Switch off" />
      </form>
    </Overlay>
  );
}
// Two texts beside each other: what the library says and what this order says.
export function Compare({ standard, text, reason = null, labels, t }) {
  return (
    <div className="termsCompare">
      <div>
        <small>{t(labels?.[0] ?? "Standard")}</small>
        <p>{standard ?? t("Not in the library")}</p>
      </div>
      <div data-now="">
        <small>{t(labels?.[1] ?? "This order")}</small>
        <p>{text ?? t("Not on the order")}</p>
      </div>
      {reason && (
        <small className="termsReason">
          {t("Reason")}: {reason}
        </small>
      )}
    </div>
  );
}
export function EditText({ clause, busy, error, save, close, t }) {
  const [text, write] = useState(clause.text),
    own = clause.source === "OWN",
    keep = own ? [] : blanksOf(clause.text);
  return (
    <Overlay title={own ? "Own clause" : "Edit the text"} close={close} t={t}>
      <form
        className="termsForm"
        onSubmit={(e) => {
          const { reason, title } = read(e);
          save({
            action: "edit",
            id: clause.id,
            version: clause.version,
            text,
            title,
            reason,
          });
        }}
      >
        {own ? (
          <label>
            {t("Title")}
            <input
              name="title"
              defaultValue={clause.title}
              minLength={3}
              maxLength={120}
              required
            />
          </label>
        ) : (
          <p>
            <b>
              {clause.no} {clause.title}
            </b>
            <small>{clause.standard}</small>
          </p>
        )}
        <label>
          {t("Text for this order")}
          <textarea
            rows={6}
            minLength={ownText}
            maxLength={4000}
            required
            value={text}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        {keep.length > 0 && <Blanks {...{ t }} only={keep} />}
        <Reason t={t} />
        {error}
        <Foot {...{ close, busy, t }} label="Save" />
      </form>
    </Overlay>
  );
}
export function CategorySelect({ t, ...rest }) {
  return (
    <label>
      {t("Category")}
      <select {...rest}>
        {Object.entries(termCategories).map(([key, title]) => (
          <option key={key} value={key}>
            {t(title)}
          </option>
        ))}
      </select>
    </label>
  );
}
export function OwnClause({ busy, error, save, close, t }) {
  return (
    <Overlay title={t("Add own clause")} close={close} t={t}>
      <form
        className="termsForm"
        onSubmit={(e) => save({ action: "own", ...read(e) })}
      >
        <CategorySelect name="category" defaultValue="QUALITY" t={t} />
        <label>
          {t("Title")}
          <input name="title" minLength={3} maxLength={120} required />
        </label>
        <label>
          {t("Text")}
          <textarea
            name="text"
            rows={5}
            minLength={ownText}
            maxLength={4000}
            required
          />
        </label>
        <Reason t={t} />
        <small>{t("An own clause needs the approval that the band names.")}</small>
        {error}
        <Foot {...{ close, busy, t }} label="Add" />
      </form>
    </Overlay>
  );
}
// The blanks by their names, for a reader who does not write clauses.
export const withLabels = (text, t) =>
  text.replace(/\{\{(\w+)\}\}/g, (all, k) =>
    placeholders[k] ? "[" + t(placeholders[k]) + "]" : all,
  );
export function AddClause({ order, have, busy, error, save, close, t }) {
  const [category, choose] = useState(""),
    [typed, type] = useState(""),
    [q, find] = useState("");
  const { data, error: failed } = useServerData(
    true,
    library + "/clauses",
    "",
    { ...(category && { category }), ...(q && { q }) },
    "",
    true,
  );
  const rows = (data?.rows ?? []).filter((r) =>
    r.appliesTo.includes(order.type),
  );
  return (
    <Overlay title={t("Add clause")} close={close} t={t}>
      <div className="termsForm">
        <form
          className="termsFind"
          onSubmit={(e) => {
            e.preventDefault();
            find(typed.trim());
          }}
        >
          <label>
            {t("Search the library")}
            <input
              type="search"
              value={typed}
              onChange={(e) => type(e.target.value)}
              onBlur={() => find(typed.trim())}
            />
          </label>
          <label>
            {t("Category")}
            <select
              value={category}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">{t("All categories")}</option>
              {Object.entries(termCategories).map(([key, title]) => (
                <option key={key} value={key}>
                  {t(title)}
                </option>
              ))}
            </select>
          </label>
        </form>
        {error}
        {failed && <ApiState error={failed} t={t} />}
        {!data && !failed && <p role="status">{t("Loading")}</p>}
        {data && !rows.length && (
          <p className="termsEmpty">{t("No clause fits")}</p>
        )}
        <ul className="termsPick">
          {rows.map((r) => {
            const there = have.has(r.code);
            return (
              <li key={r.id}>
                <div>
                  <b>{r.title}</b>
                  <small>
                    {r.code} · {t(r.categoryTitle)}
                  </small>
                  <p>{withLabels(r.text, t)}</p>
                </div>
                <button
                  type="button"
                  disabled={busy || there}
                  aria-label={t("Add") + ": " + r.title}
                  onClick={() => save({ action: "add", code: r.code })}
                >
                  {t(there ? "On the order" : "Add")}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Overlay>
  );
}
// The late delivery and warranty values stand on the head of the order.
const fields = [
  { name: "ldWeekBp", label: "Late delivery, % a week", unit: 100, max: 100 },
  { name: "ldCapBp", label: "Late delivery, highest %", unit: 100, max: 100 },
  { name: "warrantyMonths", label: "Warranty, months", unit: 1, max: 600 },
];
export const ValueFields = ({ values, t }) => (
  <div className="termsFields">
    {fields.map(({ name, label, unit, max }) => (
      <label key={name}>
        {t(label)}
        <input
          name={name}
          type="number"
          inputMode="decimal"
          min="0"
          max={max}
          step={1 / unit}
          defaultValue={shown(values[name], unit)}
        />
      </label>
    ))}
  </div>
);
export const readFields = (b) => ({
  ldWeekBp: hundredths(b.ldWeekBp),
  ldCapBp: hundredths(b.ldCapBp),
  warrantyMonths: months(b.warrantyMonths),
});
export function ChangeValues({ data, busy, error, save, close, t }) {
  return (
    <Overlay title={t("Values of the clauses")} close={close} t={t}>
      <form
        className="termsForm"
        onSubmit={(e) => {
          const b = read(e);
          save({
            action: "values",
            version: data.version,
            reason: b.reason,
            ...readFields(b),
          });
        }}
      >
        <ValueFields values={data.values} t={t} />
        <small>
          {t("The days of credit come from the payment term of the order.")}
        </small>
        <Reason t={t} />
        {error}
        <Foot {...{ close, busy, t }} label="Save" />
      </form>
    </Overlay>
  );
}
