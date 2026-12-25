export const registrationFlag = "ff.ctr.p1703",
  registerRight = "ctr.subcontractor.register",
  registerPath = "/ctr/subcontractors",
  changesPath = "/ctr/subcontractor-changes";
export const tradeUnits = {
  "RCC labour": ["m³"],
  Reinforcement: ["MT", "kg"],
  Formwork: ["m²"],
  Piling: ["m", "No"],
  "Bored piles": ["m", "m³"],
  "Girder launching": ["No", "MT"],
  Electrical: ["Point", "No", "m"],
  Plumbing: ["m", "Point", "No"],
  Finishing: ["m²"],
  Earthwork: ["m³"],
  Roads: ["m", "m²"],
  Waterproofing: ["m²"],
  Other: ["No", "m", "m²", "m³", "MT", "Day"],
};
export const papers = {
  panCard: "PAN card",
  gst: "GST certificate",
  cheque: "Cancelled cheque",
  licence: "Labour licence",
  pf: "PF registration",
  esi: "ESI registration",
  insurance: "Insurance policy",
  udyam: "Udyam certificate",
  deed: "Deed or incorporation certificate",
  completion: "Completion certificate",
  lower: "Lower deduction certificate",
};
export const sections = [
  "Firm",
  "People",
  "Tax",
  "Bank",
  "Labour and safety",
  "Capability",
  "Rate card",
  "Class and limits",
];
export function checklist(f, rules) {
  const required = new Set(
    ["*", f.constitution, ...(f.trades || [])].flatMap(
      (key) => rules[key] || [],
    ),
  );
  const list = [];
  function add(
    type,
    key = type,
    validTo = "",
    needed = required.has(type),
    suffix = "",
  ) {
    list.push({
      type,
      key,
      label: papers[type] + suffix,
      required: needed,
      validTo: validTo || f.documents?.[key]?.validTo || "",
      fileId: f.documents?.[key]?.fileId || "",
    });
  }
  for (const type of Object.keys(papers)) {
    if (type === "gst") {
      if (f.gstStatus === "REGISTERED")
        (f.gst?.length ? f.gst : [{}]).forEach((r, i) =>
          add(type, "gst" + i, "", true, r.state ? " · " + r.state : ""),
        );
    } else if (type === "completion")
      Array.from({ length: Math.max(f.works?.length || 0, 1) }, (_, i) =>
        add(type, "completion" + i, "", required.has(type), " " + (i + 1)),
      );
    else if (type === "lower")
      add(type, type, f.lowerTo, !!f.lowerNo || required.has(type));
    else
      add(
        type,
        type,
        type === "licence"
          ? f.licenceTo
          : type === "insurance"
            ? f.policyTo
            : "",
      );
  }
  return list;
}
export function missing(f, rules) {
  const gaps = sections.map(() => []);
  function need(i, v, label) {
    if (!v || (typeof v === "string" && !v.trim()))
      gaps[i].push(label + " missing");
  }
  for (const [key, label] of Object.entries({
    name: "Legal name",
    constitution: "Constitution",
    address: "Registered address",
    state: "State",
    pin: "PIN",
  }))
    need(0, f[key], label);
  for (const [key, label] of [
    ["owner", "Owner or partner"],
    ["site", "Site in-charge"],
    ["accounts", "Accounts person"],
  ]) {
    if (key === "accounts" && !Object.values(f[key] || {}).some(Boolean))
      continue;
    need(1, f[key]?.name, label);
    need(1, f[key]?.mobile, label + " mobile");
  }
  need(2, f.pan, "PAN");
  need(2, f.panName, "Name on PAN");
  need(2, f.gstStatus, "GST status");
  if (f.gstStatus === "REGISTERED")
    for (const row of f.gst?.length ? f.gst : [{}]) {
      need(2, row.gstin, "GSTIN");
      need(2, row.state, "GST state");
      need(2, row.from, "Active from");
    }
  if (
    ["lowerNo", "lowerBp", "lowerLimitPaise", "lowerFrom", "lowerTo"].some(
      (k) => f[k] != null && f[k] !== "",
    )
  )
    for (const k of [
      "lowerNo",
      "lowerBp",
      "lowerLimitPaise",
      "lowerFrom",
      "lowerTo",
    ])
      need(2, f[k] === 0 || f[k], "Lower certificate " + k.slice(5));
  for (const [key, label] of Object.entries({
    accountName: "Account name",
    accountNumber: "Account number",
    ifsc: "IFSC",
    bank: "Bank",
    branch: "Branch",
  }))
    need(3, f[key], label);
  need(5, f.trades?.length, "Trades");
  need(7, f.class, "Class");
  need(7, f.approvedTrades?.length, "Approved trades");
  need(7, f.projects?.length, "Project");
  for (const d of checklist(f, rules))
    if (d.required) {
      const i =
        {
          deed: 0,
          udyam: 0,
          cheque: 3,
          panCard: 2,
          gst: 2,
          lower: 2,
          completion: 5,
        }[d.type] ?? 4;
      need(i, d.fileId, d.label);
      if (["licence", "insurance"].includes(d.type))
        need(i, d.validTo, d.label + " valid to");
    }
  return gaps;
}
