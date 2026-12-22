const terms = "proj.baseline_pack.view",
  tower = "bill.control_tower.view",
  boq = "proj.version.view",
  wbs = "proj.wbs.view",
  retention = "bill.retention.view";
const groups = [
  "Contract",
  "Milestones",
  "Contract terms",
  "Money",
  "Billing basis",
  "WBS and BOQ",
  "Team",
];
const data = [
  [0, "Project data sheet", "field value", terms],
  [
    0,
    "Contract summary",
    "client number type start completion valuePaise withGstPaise advancePct retentionPct",
    terms,
  ],
  [0, "Key dates", "start completion revised dlpEnd gonePct donePct daysLeft"],
  [
    0,
    "Contract amendments log",
    "number field oldValue newValue reason date status approvedBy",
    terms,
  ],
  [
    0,
    "Completion time and extensions",
    "loa startRule start months days completion reason askedDays grantedDays approval requested revised daysLeft",
  ],
  [
    1,
    "Milestones register",
    "code name planned actual status contractual paymentLinked lateDays",
  ],
  [
    1,
    "Payment milestones",
    "code name planned stage paysPct paysPaise status",
    tower,
  ],
  [
    1,
    "Milestone achievement",
    "code name planned actual plannedPaise actualPaise lateDays earlyDays status photo",
  ],
  [
    1,
    "Withheld and released",
    "code name withheldPct toWithholdPaise withheldPaise releasedPaise heldPaise release",
    tower,
  ],
  [
    1,
    "LD exposure",
    "code name lateDays ratePct unit capPct exposurePaise capPaise",
    terms,
  ],
  [2, "Payment terms sheet", "clause value reference source", terms],
  [
    2,
    "Commercial baseline summary",
    "pack boq valuePaise clauses status approvedBy",
    terms,
  ],
  [
    2,
    "Guarantees and expiry",
    "name percent amountPaise form due validTo daysToExpiry warning",
    terms,
  ],
  [
    2,
    "DLP register",
    "part months startsFrom handover end release amountPaise",
    terms,
  ],
  [2, "Points to raise", "point status date answer", terms],
  [
    3,
    "Advances and recovery",
    "reference date direction paidPaise recoveredPaise remainingPaise",
    "bill.advance.view",
  ],
  [
    3,
    "Retention and defects period",
    "bill party amountPaise release date",
    retention,
  ],
  [
    3,
    "Money in and out",
    "month billedPaise receivedPaise heads paidPaise netPaise",
    tower,
    "fin.pl.view",
  ],
  [
    3,
    "Payments received",
    "bill amountPaise deductionsPaise receivedPaise date",
    tower,
  ],
  [
    4,
    "Billing basis by part",
    "part basis valuePaise sharePct achievedPaise claimedPaise claimablePaise",
    terms,
    tower,
  ],
  [
    4,
    "Stage-wise payment schedule",
    "part code name weightPct effectivePct amountPaise wbs proof status achievedOn",
    terms,
    tower,
  ],
  [
    4,
    "Claimable and claimed",
    "part code name achievedPaise claimedPaise claimablePaise nextBill",
    terms,
    tower,
  ],
  [
    5,
    "WBS with codes",
    "wbs name level control weightPct amountPaise sharePct",
    wbs,
    boq,
  ],
  [
    5,
    "BOQ with WBS codes",
    "wbs item description unit quantity ratePaise amountPaise",
    boq,
    wbs,
  ],
  [
    5,
    "BOQ-to-WBS mapping",
    "item description wbs sharePct amountPaise status",
    boq,
    wbs,
  ],
  [5, "Abstract by WBS section", "section items amountPaise", boq, wbs],
  [6, "Team and stakeholders", "role name organisation phone email"],
];
export const projectCatalog = data.map(([i, title, fields, ...rights]) => ({
  title,
  key: title.toLowerCase().replaceAll(" ", "-"),
  group: groups[i],
  rights,
  chain:
    [3, 4].includes(i) || title === "Withheld and released"
      ? "projmoney"
      : "project",
  columns: ["project", ...fields.split(" ")].map((key) => ({
    key,
    label: key
      .replace(/Paise$/, " (₹)")
      .replace(/Pct$/, " %")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/^./, (s) => s.toUpperCase())
      .replace("Wbs", "WBS")
      .replace("Dlp", "DLP")
      .replace("Gst", "GST")
      .replace("Boq", "BOQ")
      .replace("Loa", "LOA"),
    type: key.endsWith("Paise") ? "money" : "text",
  })),
}));
export const projectPermissions = Object.fromEntries(
  projectCatalog.map((r) => [r.key, "proj.project.view"]),
);
