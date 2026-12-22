import { createContext, useContext } from "react";
import {
  absent,
  share,
  plus,
  termMap,
  bp,
  guaranteeWarning,
  ldFrom,
} from "./contractTerms";
export const Translate = createContext((key) => key);
// Keep the crore part together, as in the contract schedule.
export function cash(n) {
  const digits = (Math.abs(n) / 100)
    .toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
    .split(",");
  return (
    "₹" +
    (n < 0 ? "−" : "") +
    (digits.length <= 4
      ? digits.join(",")
      : [digits.slice(0, -3).join(""), ...digits.slice(-3)].join(","))
  );
}
export function Input({
  label,
  value = "",
  set,
  choices = null,
  type = "text",
  name = "",
  disabled = false,
}) {
  const t = useContext(Translate);
  const props = {
    name: name || label,
    value: value ?? "",
    disabled,
    onChange: (e) => set(e.target.value),
  };
  const picked = choices?.find(
    (a) => String(Array.isArray(a) ? a[0] : a) === String(value),
  );
  const full = picked && t(Array.isArray(picked) ? picked[1] : picked);
  const box = (
    <label>
      {t(label)}
      {choices ? (
        <select {...props}>
          <option value="">{t("Select")}</option>
          {choices.map((a) => {
            const [id, title] = Array.isArray(a) ? a : [a, a];
            return (
              <option key={id} value={id}>
                {t(title)}
              </option>
            );
          })}
        </select>
      ) : (
        <input
          {...props}
          type={type}
          step={type === "number" ? "any" : undefined}
          maxLength={200}
        />
      )}
    </label>
  );
  return choices ? (
    <div className="projChoice">
      {box}
      {full?.length > 17 && <small>{full}</small>}
    </div>
  ) : (
    box
  );
}
export function Tick({ label, value, set }) {
  const t = useContext(Translate);
  return (
    <label className="projCheck">
      <input
        type="checkbox"
        checked={!!value}
        onChange={(e) => set(e.target.checked)}
      />
      {t(label)}
    </label>
  );
}
const multi = {
  "Deductions from bills": ["Deduction", "Percent"],
  "Quantity variation": ["Material", "Plus", "Minus"],
  "Item variation rates": ["Work", "Rate", "Unit"],
  "Payment stages": ["Stage code", "Part", "Name", "Weight", "WBS", "Proof"],
  "Defect liability": ["Part", "Months", "From", "Handover", "Release"],
  "Points to raise": ["Point", "Status", "Date", "Answer"],
  "Billing basis": ["Part", "Value", "Basis", "Template"],
};
const single = {
  "Performance guarantee": [
    "Percent",
    "Rule",
    "Form",
    "Number",
    "Bank",
    "Days after LOA",
    "Validity",
  ],
  "Security deposit": ["Percent", "Method", "Limit", "Release"],
  Retention: ["Percent", "Basis", "Limit", "Release"],
  "Mobilisation advance": [
    "Percent",
    "Instalments",
    "Interest",
    "Guarantee",
    "Recovery",
  ],
  "Secured advance": ["Percent", "Recovery"],
  "Minimum interim bill": ["Amount"],
  "Billing and payment": ["Cycle", "Days", "Certification days", "Basis"],
  "GST on the sale value": ["Percent"],
  "Price escalation": ["Clause", "Applies", "Basis", "Base month"],
  "Deviation limit": ["Percent", "Rule"],
};
const numeric = [
  "Percent",
  "Limit",
  "Weight",
  "Days",
  "Months",
  "Plus",
  "Minus",
  "Rate",
  "Amount",
  "Value",
  "Support",
  "Years",
  "Fee",
  "Days after LOA",
];
const choice = {
  From: ["Completion", "Handover"],
  Status: ["Open", "Raised", "Answered"],
  Template: ["Building", "Bridge", "E&M package"],
  Applies: ["Yes", "No"],
};
const stageTemplates = {
  Bridge: [
    ["Foundations", 28],
    ["Substructure", 22],
    ["Superstructure", 35],
    ["Approaches and road work", 10],
    ["Finishing and handover", 5],
  ],
  Building: [
    ["Foundations", 20],
    ["Structure", 50],
    ["Finishes", 25],
    ["Handover", 5],
  ],
  "E&M package": [
    ["Supply", 50],
    ["Installation", 35],
    ["Commissioning", 15],
  ],
};
export function Terms({ p, change, o, title, clauseOnly = false }) {
  const t = useContext(Translate),
    terms = p.terms,
    c = p.contract,
    rows = terms[title],
    list = multi[title],
    off = rows === absent;
  const details = termMap[title] || {};
  const fields =
    list ||
    single[title] ||
    (c.contractType === "HAM" ? ["Support", "Years", "Maintenance"] : ["Fee"]);
  const update = (value, patch = {}, extra = {}) =>
    change({
      terms: { ...terms, [title]: value, ...extra },
      contract: { ...c, ...patch },
    });
  const points = title === "Points to raise",
    payment = title === "Payment stages",
    basis = title === "Billing basis";
  const entries = off ? [] : list ? rows || [] : [rows || {}];
  const add = () =>
    update([
      ...entries,
      {
        item: "",
        ...(points ? { Status: "Open" } : {}),
        ...(basis ? { Value: String(c.valuePaise / 100) } : {}),
        ...(payment
          ? { Part: terms["Billing basis"]?.[0]?.item || "Whole project" }
          : {}),
        ...(title === "Defect liability" ? { From: "Completion" } : {}),
      },
    ]);
  function set(i, k, v) {
    const value = { ...entries[i], [k]: v },
      patch = {},
      extra = {};
    const next = entries.map((r, j) => (i === j ? value : r));
    if (details[k]) patch[details[k]] = v;
    if (title === "Defect liability" && i === 0 && k === "Months")
      patch.dlpMonths = v;
    if (basis && k === "Template" && stageTemplates[v])
      extra["Payment stages"] = [
        ...(Array.isArray(terms["Payment stages"])
          ? terms["Payment stages"]
          : []
        ).filter((r) => r.Part !== value.item),
        ...stageTemplates[v].map(([Name, w], j) => ({
          item: String(j + 1).padStart(2, "0"),
          Name,
          Part: value.item,
          Weight: String(w),
        })),
      ];
    if (title === "Performance guarantee" && k === "Days after LOA")
      value.Due = plus(c.loaDate, 0, +v);
    update(list ? next : value, patch, extra);
  }
  return (
    <section className="compareLine stack">
      <div className="heading">
        <strong>{t(title)}</strong>
        {!points && !basis && !payment && (
          <Tick
            label={absent}
            value={off}
            set={(yes) =>
              update(
                yes ? absent : list ? [] : {},
                Object.fromEntries(
                  [
                    ...Object.values(details),
                    ...(title === "Defect liability" ? ["dlpMonths"] : []),
                  ].map((k) => [k, ""]),
                ),
              )
            }
          />
        )}
      </div>
      {entries.map((r, i) => (
        <div key={i} className={list ? "termRow" : ""}>
          <div className="projFields">
            {fields.map((label, j) => {
              const k = list && j === 0 ? "item" : label;
              if (
                basis &&
                label === "Template" &&
                r.Basis !== "Stage-wise % of work"
              )
                return null;
              const choices =
                title === "GST on the sale value"
                  ? o.rates.map((n) => [n, n + " %"])
                  : basis && label === "Basis"
                    ? [
                        "BOQ item rate",
                        "Milestone payment",
                        "Stage-wise % of work",
                        "Area rate",
                      ]
                    : choice[k];
              const type = numeric.includes(k)
                ? "number"
                : ["Handover", "Date", "Validity"].includes(k)
                  ? "date"
                  : k === "Base month"
                    ? "month"
                    : "text";
              return (
                <Input
                  key={k}
                  disabled={clauseOnly && Boolean(details[k])}
                  label={label}
                  choices={choices}
                  name={title + "-" + i + "-" + k}
                  value={details[k] ? c[details[k]] : r[k]}
                  set={(v) => set(i, k, v)}
                  type={type}
                />
              );
            })}
          </div>
          {r.Percent && +r.Percent <= 100 && (
            <p>
              {r.Percent} % = {cash(share(c.valuePaise, r.Percent))}
            </p>
          )}
          {r.Due && (
            <p>
              {t("Due")} · {r.Due}
            </p>
          )}
          {list && (
            <button onClick={() => update(entries.filter((_, j) => j !== i))}>
              {t("Remove")}
            </button>
          )}
        </div>
      ))}
      {title === "Performance guarantee" && guaranteeWarning(c) && (
        <p className="projWarn">{guaranteeWarning(c)}</p>
      )}
      {title === "GST on the sale value" && !off && (
        <small>{t("Confirm with tax adviser")}</small>
      )}
      {payment && (
        <p>
          {t("Total")} ·{" "}
          {entries.reduce((n, r) => n + bp(r.Weight || 0), 0) / 100}%
        </p>
      )}
      {basis && (
        <p>
          {t("Total")} ·{" "}
          {cash(entries.reduce((n, r) => n + bp(r.Value || 0), 0))} /{" "}
          {cash(c.valuePaise)}
        </p>
      )}
      {!off && !points && (
        <Input
          label="Clause reference"
          value={terms.refs?.[title]}
          set={(v) =>
            change({ terms: { ...terms, refs: { ...terms.refs, [title]: v } } })
          }
        />
      )}
      {list && !off && (
        <button onClick={add}>
          {t("Add")} · {t(fields[0])}
        </button>
      )}
    </section>
  );
}
export function Payment({ p, change, o }) {
  const t = useContext(Translate),
    c = p.contract,
    ld = ldFrom(c.ldSummary);
  const groups = [
    [
      "Guarantees and deposits",
      "Performance guarantee",
      "Security deposit",
      "Retention",
    ],
    ["Advances", "Mobilisation advance", "Secured advance"],
    [
      "Bills and deductions",
      "Billing and payment",
      "Minimum interim bill",
      "Deductions from bills",
      "GST on the sale value",
    ],
    [
      "Changes and prices",
      "Price escalation",
      "Deviation limit",
      "Quantity variation",
      "Item variation rates",
    ],
    ["Defect liability and LD", "Defect liability"],
    [
      "By contract type",
      "Billing basis",
      ...(["EPC", "LUMP_SUM"].includes(c.contractType) ||
      p.terms["Payment stages"]
        ? ["Payment stages"]
        : []),
      ...(["COST_PLUS", "HAM"].includes(c.contractType)
        ? ["By contract type"]
        : []),
    ],
  ];
  return (
    <>
      <small>
        {t("Additional clauses are kept in the commercial baseline.")}
      </small>
      {groups.map(([name, ...sections]) => (
        <article className="panel padBox stack" key={name}>
          <h2>{t(name)}</h2>
          {sections
            .filter(
              (title) =>
                !["Payment stages", "Billing basis"].includes(title) ||
                !p.terms["Payment stages"]?.some?.((s) => s.Parent),
            )
            .map((title) => (
              <Terms key={title} {...{ title, p, change, o }} />
            ))}
          {name === "Defect liability and LD" && (
            <>
              <Input
                label="LD in words"
                value={c.ldSummary}
                set={(ldSummary) => change({ contract: { ...c, ldSummary } })}
              />
              {ld.rate && (
                <p>
                  {ld.rate}% · {cash(share(c.valuePaise, ld.rate))}{" "}
                  {ld.cap && " · " + t("Cap") + " " + ld.cap + "%"}
                </p>
              )}
            </>
          )}
        </article>
      ))}
    </>
  );
}
