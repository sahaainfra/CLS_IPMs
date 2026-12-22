import { inWords } from "../../../shared/rupees.js";
export const absent = "Not in contract";
export const types = {
  ITEM_RATE: ["Item rate", "Measured quantities at BOQ rates."],
  LUMP_SUM: ["Lump sum", "One price for the whole work, paid by stages."],
  EPC: ["EPC", "Design and build for a fixed price, paid by stages."],
  HAM: [
    "HAM (hybrid annuity)",
    "40 % during construction, the balance as annuities.",
  ],
  COST_PLUS: ["Cost plus", "Actual cost plus an agreed fee."],
};
export const lifecycle = [
  "Setup",
  "Mobilisation",
  "Execution",
  "Substantially complete",
  "Defect liability period",
  "Closed",
];
export const titles = [
  "Key dates",
  "Milestone terms",
  "Micro milestones",
  "Performance guarantee",
  "Security deposit",
  "Retention",
  "Mobilisation advance",
  "Secured advance",
  "Minimum interim bill",
  "Deductions from bills",
  "Price escalation",
  "Deviation limit",
  "Quantity variation",
  "Item variation rates",
  "Payment stages",
  "Defect liability",
  "Points to raise",
  "Billing and payment",
  "GST on the sale value",
  "By contract type",
  "Billing basis",
];
// Keys and values are escaped independently so a pasted clause can contain separators.
const escape = (v) =>
  String(v)
    .replaceAll("%", "%25")
    .replaceAll("|", "%7C")
    .replaceAll("\n", "%0A")
    .replaceAll("\r", "%0D");
const unescapeValue = (v) =>
  v
    .replaceAll("%0D", "\r")
    .replaceAll("%0A", "\n")
    .replaceAll("%7C", "|")
    .replaceAll("%25", "%");
export function toClauses(terms) {
  const fields = (o) => Object.entries(o).map(([k, v]) => k + ": " + escape(v));
  const clauses = titles
    .filter((t) => terms[t] != null)
    .map((title) => {
      const value = terms[title];
      return {
        title,
        ref: terms.refs?.[title] || "",
        summary:
          value === absent
            ? absent
            : Array.isArray(value)
              ? value
                  .map(({ item, ...r }) =>
                    [escape(item ?? ""), ...fields(r)].join(" | "),
                  )
                  .join("\n")
              : fields(value).join("\n"),
      };
    });
  return clauses.flatMap((c) => {
    if (c.title !== "Payment stages" || c.summary.length <= 2000) return [c];
    const chunks = [];
    for (const line of c.summary.split("\n")) {
      if (!chunks.length || chunks.at(-1).length + line.length + 1 > 2000)
        chunks.push(line);
      else chunks[chunks.length - 1] += "\n" + line;
    }
    return chunks.map((summary, i) => ({
      ...c,
      title: c.title + " " + (i + 1),
      summary,
    }));
  });
}
export function fromClauses(clauses) {
  const out = {},
    refs = {};
  function read(line) {
    const at = line.indexOf(": ");
    return [line.slice(0, at), unescapeValue(line.slice(at + 2))];
  }
  const split = clauses
    .filter((r) => /^Payment stages \d+$/.test(r.title))
    .sort(
      (a, b) =>
        Number(a.title.split(" ").pop()) - Number(b.title.split(" ").pop()),
    );
  if (split.length)
    clauses = [
      ...clauses,
      {
        title: "Payment stages",
        ref: split[0].ref,
        summary: split.map((r) => r.summary).join("\n"),
      },
    ];
  for (const { title, ref, summary } of clauses) {
    if (!titles.includes(title)) continue;
    if (ref) refs[title] = ref;
    const lines = summary.split("\n");
    out[title] =
      summary === absent
        ? absent
        : !summary
          ? []
          : lines[0].includes(" | ")
            ? lines.map((line) => {
                const [item, ...rest] = line.split(" | ");
                return {
                  item: unescapeValue(item),
                  ...Object.fromEntries(rest.map(read)),
                };
              })
            : Object.fromEntries(lines.map(read));
  }
  if (Object.keys(refs).length) out.refs = refs;
  return out;
}
export function plus(day, months = 0, days = 0) {
  if (
    !day ||
    !Number.isFinite(Date.parse(day)) ||
    Math.abs(months) > 2400 ||
    Math.abs(days) > 73000
  )
    return "";
  const d = new Date(day),
    n = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + Math.trunc(months) + 1);
  d.setUTCDate(0);
  d.setUTCDate(
    Math.min(n, d.getUTCDate()) + Number(days) + Math.round((months % 1) * 30),
  );
  return Number.isFinite(+d) ? d.toISOString().slice(0, 10) : "";
}
export const difference = (a, b) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export function scheduleEnd(start, months, days) {
  return plus(
    start,
    months,
    start?.endsWith("-01") && months > 0 && !days ? -1 : days,
  );
}
export function period(start, end) {
  if (!start || !end || end < start) return { months: 0, days: 0 };
  let months =
    (+end.slice(0, 4) - start.slice(0, 4)) * 12 +
    (+end.slice(5, 7) - start.slice(5, 7));
  if (start.endsWith("-01") && plus(end, 0, 1).endsWith("-01"))
    return { months: months + 1, days: 0 };
  if (plus(start, months) > end) months--;
  return { months, days: difference(plus(start, months), end) };
}
export const appointed = (c) =>
  c.startRule === "LOA" && c.loaDate
    ? plus(c.loaDate, 0, +c.startDays)
    : c.start;
export const ruleText = (c) =>
  c.startRule === "LOA"
    ? (+c.startDays === 10 ? "10th day" : c.startDays + " days") + " after LOA"
    : c.startRule;
export const amountWords = (n) =>
  "Rupees " + inWords(n).toLowerCase().replace(" rupees", "") + " only";
export const bp = (n) => Math.round(Number(n) * 100);
export const share = (n, pct) =>
  Number.isSafeInteger(n) && Number.isSafeInteger(bp(pct))
    ? Number((BigInt(n) * BigInt(bp(pct)) + 5000n) / 10000n)
    : 0;
export const withTax = (c) => c.valuePaise + share(c.valuePaise, c.gstPct || 0);
export function ldFrom(text) {
  const match = String(text).match(
    /(\d+(?:\.\d+)?)\s*%[^%]*?\b(?:a|per|each|every)\s+(day|week)\b.*?\bcap(?:ped)?(?:\s+at)?\s*(\d+(?:\.\d+)?)\s*%/i,
  );
  if (!match) return {};
  return { rate: match[1], unit: match[2].toLowerCase(), cap: match[3] };
}
export function guaranteeWarning(c) {
  const end = c.revisedCompletion || c.completion;
  for (const [limit, word] of [
    [end, "completion"],
    [plus(end, +c.dlpMonths || 0), "DLP ends"],
  ]) {
    if (c.guaranteeValidTo && c.guaranteeValidTo < limit)
      return (
        "Ends " + difference(c.guaranteeValidTo, limit) + " days before " + word
      );
  }
  return "";
}
export function checkTerms(terms, p) {
  const { contract: c, team, sites, milestones } = p;
  const issues = [];
  if (!c.client) issues.push("Client not chosen");
  if (!c.consultant) issues.push("Consultant not chosen");
  if (!c.contractNo) issues.push("Contract number missing");
  if (!c.start || !c.completion || c.completion < c.start)
    issues.push("Check the contract dates");
  if (!milestones?.some((m) => m.paymentLinked))
    issues.push("No payment-linked milestone");
  if (!team?.manager || !team.director)
    issues.push("Name a manager and director");
  if (!sites?.length || sites.some((s) => !s.radius))
    issues.push("Check sites and geofences");
  if (p.consultantFence === false)
    issues.push("Consultant site geofence missing");
  const stages = terms["Payment stages"];
  if (
    ["EPC", "LUMP_SUM"].includes(c.contractType) ||
    (Array.isArray(stages) && stages.length)
  ) {
    const totals = new Map();
    if (Array.isArray(stages))
      for (const row of stages) {
        const key = row.Parent || row.Part;
        totals.set(key, (totals.get(key) || 0) + bp(row.Weight));
      }
    if (!totals.size) totals.set("", 0);
    for (const [part, n] of totals)
      if (n !== 10000)
        issues.push(
          "Payment stages add up to " +
            n / 100 +
            " %" +
            (part ? " · " + part : ""),
        );
  }
  const parts = terms["Billing basis"];
  if (
    Array.isArray(parts) &&
    parts.reduce((sum, r) => sum + bp(r.Value), 0) !== c.valuePaise
  )
    issues.push("Parts must add up to the contract value");
  const warning = guaranteeWarning(c);
  if (warning)
    issues.push(
      "Performance guarantee " + warning.toLowerCase().replace(/\d+ days /, ""),
    );
  return issues;
}
export function timeline(p, today) {
  const c = p.contract,
    end = c.revisedCompletion || c.completion;
  const left = difference(today, end),
    gone = Math.min(
      100,
      Math.max(
        0,
        Math.round(
          (100 * difference(c.start, today)) /
            Math.max(1, difference(c.start, end)),
        ),
      ),
    );
  const dates = [
    ["LOA", c.loaDate],
    ["Start", c.start],
    ["Today", today],
    ...p.milestones
      .filter((m) => m.contractual)
      .map((m) => [m.name, m.planned]),
    ["Scheduled completion", c.completion],
    ["Revised completion", c.revisedCompletion],
    ...p.defects.map((d) => [
      "DLP · " + d.part,
      d.starts_from === "Handover" && !d.handover
        ? d.months + " months after handover"
        : plus(d.starts_from === "Handover" ? d.handover : end, d.months),
    ]),
  ]
    .filter((r) => r[1])
    .sort((a, b) =>
      (a[1].includes("handover") ? "z" : a[1]).localeCompare(
        b[1].includes("handover") ? "z" : b[1],
      ),
    );
  return {
    dates,
    gone,
    left,
    status: left < 0 ? "Late" : p.done < gone ? "Behind" : "On track",
  };
}
export function synchronise(p) {
  const c = p.contract,
    t = { ...p.terms };
  t["Key dates"] = {
    LOA: c.loaNo || "",
    Date: c.loaDate || "",
    Rule: ruleText(c) || "",
    Start: c.start,
    Agreement: c.agreementDate || "",
  };
  t["Milestone terms"] = p.milestones.map((m) => ({
    item: m.code,
    Basis: m.basis,
    Target: m.target || m.name,
    Months: String(m.months ?? ""),
    Days: String(m.days ?? ""),
    Withheld: String(m.withheldPct ?? absent),
    Release: m.release || "",
  }));
  for (const [title, fields] of Object.entries(termMap)) {
    if (t[title] === absent) continue;
    const values = { ...t[title] };
    for (const [label, key] of Object.entries(fields))
      if (c[key] != null && c[key] !== "") values[label] = String(c[key]);
    if (Object.keys(values).length) t[title] = values;
  }
  for (const key of ["Performance guarantee", "Security deposit"]) {
    const a = t[key];
    if (a && a !== absent && a.Percent)
      t[key] = {
        ...a,
        Amount: String(share(c.valuePaise, a.Percent) / 100),
        ...(key === "Performance guarantee" && a["Days after LOA"] && c.loaDate
          ? { Due: plus(c.loaDate, 0, +a["Days after LOA"]) }
          : {}),
      };
  }
  if (
    Array.isArray(t["Defect liability"]) &&
    t["Defect liability"].length &&
    c.dlpMonths != null
  )
    t["Defect liability"] = t["Defect liability"].map((r, i) =>
      i ? r : { ...r, Months: String(c.dlpMonths) },
    );
  return t;
}
export const termMap = {
  "Performance guarantee": {
    Percent: "guaranteePct",
    Form: "guaranteeForm",
    Validity: "guaranteeValidTo",
  },
  Retention: {
    Percent: "retentionPct",
    Limit: "retentionLimitPct",
    Release: "retentionRelease",
  },
  "Mobilisation advance": {
    Percent: "mobAdvancePct",
    Interest: "advanceInterest",
    Recovery: "recoveryBand",
  },
  "Billing and payment": { Cycle: "billCycle", Days: "paymentDays" },
  "GST on the sale value": { Percent: "gstPct" },
  "Price escalation": { Basis: "priceBasis" },
  "Deviation limit": { Percent: "deviationPct" },
  "By contract type": {
    Support: "supportPct",
    Years: "annuityYears",
    Maintenance: "maintenance",
    Fee: "feePct",
  },
};

export function usualMilestones(p) {
  const c = p.contract;
  const bridge = ["BRIDGE", "ROAD"].includes(p.basics.type);
  const list = bridge
    ? [
        "Appointed date",
        "Piling",
        "Substructure",
        "Superstructure",
        "Completion",
      ]
    : ["Start of work", "Foundations", "Structure", "Finishes", "Completion"];
  const epc = c.contractType === "EPC";
  if (epc) list.push("All drawings submitted");
  return list.map((name, i) => {
    const value = epc && i >= 1 && i <= 4;
    const days = Math.round(
      difference(c.start, c.completion) * [0, 0.25, 0.5, 0.75, 1, 0.05][i],
    );
    return {
      name,
      code: ["M-01", "M-04", "M-13", "M-16", "M-20", "M-02"][i],
      basis: value
        ? "Share of contract value"
        : i === 5
          ? "Deliverable"
          : "Time from start",
      target: value
        ? ["", "1/8", "1/2", "3/4", "Full"][i] + " of contract value"
        : name,
      plannedPct: value ? [0, 12.5, 50, 75, 100][i] : null,
      days,
      planned: plus(c.start, 0, days),
      contractual: true,
      paymentLinked: value || i === 4,
      withheldPct: absent,
    };
  });
}

// Resolve commercial values once so checks, the register and money reports agree.
export function termsOf(project, pack = null, asOf = project.today) {
  const c = {
    ...(project.contract || project),
    ...project.clientContract?.fields,
  };
  const t = {
    ...project.terms,
    ...(pack?.clauses ? fromClauses(pack.clauses) : pack?.terms || {}),
  };
  const end = c.revisedCompletion || c.completion;
  const items = Object.entries(t)
    .filter(([k]) => titles.includes(k))
    .map(([title, raw]) => {
      let value = raw,
        source = "Commercial baseline clause";
      if (termMap[title] && raw !== absent && !Array.isArray(raw)) {
        value = { ...raw };
        for (const [field, key] of Object.entries(termMap[title])) {
          if (c[key] != null && c[key] !== "") {
            value[field] = String(c[key]);
            source =
              project.clientContract?.fields?.[key] != null
                ? "Client contract"
                : "Contract field";
          }
        }
      }
      const required = [
        "Performance guarantee",
        "Retention",
        "Billing and payment",
        "Minimum interim bill",
        "Defect liability",
      ].includes(title);
      const empty =
        raw == null ||
        raw === "" ||
        (typeof raw === "object" && !Object.keys(raw).length);
      if (empty && required) value = "Not set";
      let amountPaise = null;
      if (value !== absent && value !== "Not set") {
        if (title === "Minimum interim bill") amountPaise = bp(value.Amount);
        else if (value.Percent != null && title !== "Secured advance")
          amountPaise = share(c.valuePaise, value.Percent);
        if (title === "Performance guarantee") {
          const days = value["Days after LOA"];
          if (days && c.loaDate) value.Due = plus(c.loaDate, 0, +days);
        }
        if (title === "Deductions from bills" && Array.isArray(value))
          value = value.map((r) => ({
            ...r,
            amountPaise: t["Minimum interim bill"]?.Amount
              ? share(bp(t["Minimum interim bill"].Amount), r.Percent)
              : null,
          }));
        if (title === "Defect liability" && Array.isArray(value))
          value = value.map((r) => {
            const start = r.From === "Completion" ? end : r.Handover;
            const endsOn = start ? plus(start, +r.Months) : null;
            return {
              ...r,
              endsOn,
              status: !endsOn
                ? "Awaiting handover"
                : endsOn < asOf
                  ? "Ended"
                  : "Active",
            };
          });
      }
      return { title, value, source, ref: t.refs?.[title] || "", amountPaise };
    });
  for (const title of [
    "Performance guarantee",
    "Retention",
    "Billing and payment",
    "Minimum interim bill",
    "Defect liability",
  ])
    if (!(title in t))
      items.push({
        title,
        value: "Not set",
        source: "Contract field",
        ref: "",
        amountPaise: null,
      });
  const ld = ldFrom(c.ldSummary);
  const warnings = [];
  const validTo = c.guaranteeValidTo;
  const cover = plus(end, +(t["Performance guarantee"]?.["Cover months"] || 0));
  if (validTo && cover && validTo < cover)
    warnings.push(
      "Ends " +
        difference(validTo, cover) +
        " days before " +
        (cover === end ? "completion" : "required cover ends"),
    );
  if (
    asOf &&
    validTo &&
    difference(asOf, validTo) >= 0 &&
    difference(asOf, validTo) <= 90
  )
    warnings.push("Ends in " + difference(asOf, validTo) + " days");
  return {
    items,
    warnings,
    contractType: c.contractType,
    valuePaise: c.valuePaise,
    ldSummary: c.ldSummary,
    ld: ld.unit
      ? {
          ...ld,
          ratePaise: share(c.valuePaise, ld.rate),
          capPaise: share(c.valuePaise, ld.cap),
        }
      : null,
    gstPaise: share(c.valuePaise, c.gstPct),
    withGST: withTax(c),
  };
}
export function commercialChecks(terms) {
  const checks = [];
  const add = (title, message) => checks.push({ title, message });
  const value = (k) => terms.items.find((i) => i.title === k)?.value;
  const pg = "Performance guarantee",
    ret = value("Retention");
  for (const m of terms.warnings) add(pg, m);
  if (value(pg) !== absent && !value(pg)?.Validity)
    add(pg, "Guarantee validity missing");
  if (ret && ret !== absent) {
    if (!ret.Release) add("Retention", "Retention release rule missing");
    if (+ret.Percent > +ret.Limit) add("Retention", "Retention above limit");
  }
  for (const item of terms.items)
    if (item.value === "Not set") add(item.title, item.title + " · Not set");
  const dlp = value("Defect liability");
  if (Array.isArray(dlp))
    for (const r of dlp)
      if (!r.From) add("Defect liability", r.item + " · Start rule missing");
  const stages = value("Payment stages");
  const groups = new Map();
  if (Array.isArray(stages))
    for (const r of stages) {
      const key = r.Parent || r.Part;
      groups.set(key, (groups.get(key) || 0) + bp(r.Weight));
    }
  if (!groups.size && ["EPC", "LUMP_SUM"].includes(terms.contractType))
    add("Payment stages", terms.contractType + " with no payment stages");
  for (const [k, n] of groups)
    if (n !== 10000)
      add(
        "Payment stages",
        k +
          " · " +
          n / 100 +
          " %: " +
          Math.abs(10000 - n) / 100 +
          (n < 10000 ? " % missing" : " % over"),
      );
  if (terms.contractType === "HAM" && !value("By contract type")?.Support)
    add("By contract type", "Construction support missing");
  if (terms.contractType === "COST_PLUS" && !value("By contract type")?.Fee)
    add("By contract type", "Fee missing");
  return checks;
}
