import { cash } from "../../../shared/rupees";
import { hrText } from "./home/labels";

const day = (value) =>
  value
    ? new Date(value + "T00:00:00Z").toLocaleDateString("en-IN", {
        dateStyle: "medium",
        timeZone: "UTC",
      })
    : "—";
// The master's short name reads as a level elsewhere in HR.
export const partName = (name) => (name === "Basic" ? "Basic pay" : name);
export function PayFacts({ pay, t }) {
  return [
    ["Monthly gross pay", cash(pay.grossPaise)],
    ...pay.parts.map((p) => [partName(p.name), cash(p.amountPaise)]),
    ["Pay from", day(pay.effectiveOn)],
  ].map(([label, value]) => (
    <div key={label}>
      <dt>{t(label)}</dt>
      <dd>{value}</dd>
    </div>
  ));
}
// The details and the pay of a new or changed person on one approval card.
export function StaffCard({ staff, language }) {
  const t = hrText(language);
  return (
    <section className="panel padBox staffCard">
      <h2>
        {staff.name} · {t(staff.kind)}
      </h2>
      <dl className="facts">
        {[
          ["Code", staff.code],
          ["Project", staff.project],
          ["Designation", staff.designation],
          ["Joining date", day(staff.joined)],
          ...(staff.presentPaise
            ? [["Present monthly pay", cash(staff.presentPaise)]]
            : []),
          ...(staff.reason ? [["Reason", staff.reason]] : []),
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{value || t("Not set")}</dd>
          </div>
        ))}
        <PayFacts pay={staff} t={t} />
      </dl>
    </section>
  );
}
const names = {
  name: "Full name",
  designation: "Designation",
  joined: "Joining date",
  reason: "Reason",
  grossPaise: "Monthly gross pay",
  effectiveOn: "Pay from",
  presentPaise: "Present monthly pay",
  parts: "Pay parts",
};
const shown = (key, value) =>
  value == null
    ? "—"
    : key.endsWith("Paise")
      ? cash(value)
      : ["joined", "effectiveOn"].includes(key)
        ? day(value)
        : key === "parts" && typeof value === "object"
          ? [value]
              .flat()
              .map((p) => p.name + " " + cash(p.amountPaise))
              .join(", ")
          : String(value);
// What the maker corrected after a send back, in words instead of field names.
export function StaffChange({ change, language }) {
  const t = hrText(language),
    [, field, , inner] = change.path.split("."),
    key = inner ?? field;
  return (
    <p>
      {t(names[field] || field)} · <del>{shown(key, change.before)}</del> →{" "}
      <mark>{shown(key, change.after)}</mark>
    </p>
  );
}
