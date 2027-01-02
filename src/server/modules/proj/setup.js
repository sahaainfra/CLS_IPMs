import {
  pricedStages,
  stageTree,
  checkSchedule,
} from "../../../client/modules/proj/billingBasis.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { can } from "../../platform/authz/index.js";
import { today } from "../updates/store.js";
import { rows } from "./provision.js";
import {
  types,
  checkTerms,
  synchronise,
  bp,
  share,
  ldFrom,
  absent,
  appointed,
  titles,
  toClauses,
  fromClauses,
  plus,
} from "../../../client/modules/proj/contractTerms.js";
import { validProject } from "../../../shared/numbering.js";
import { placeFields } from "../core/calendar.js";
export const CHECKLISTS = {
  ACTIVATE: [
    "Contract summary and key dates checked against the contract",
    "Client, consultant and funding agency checked",
    "Sites and geofences checked",
    "Project manager and project director named",
  ],
  MOVE: ["Stage deliverables verified", "Outstanding obligations reviewed"],
};
const templates = {
  BUILDING: "Building",
  BRIDGE: "Bridge",
  ROAD: "Road",
  WATER: "Water pipeline",
  INDUSTRIAL: "Industrial plant",
  RAIL: "Rail",
  EPC: "EPC",
  OTHER: "Other",
};
const object = (x) => x != null && typeof x === "object" && !Array.isArray(x);
const empty = (x) => x == null || x === "";
const integer = (v, max) =>
  !empty(v) && Number.isSafeInteger(+v) && +v >= 0 && +v <= max;
const percent = (v) =>
  !empty(v) && /^\d{1,3}(\.\d{1,2})?$/.test(String(v)) && +v <= 100;
const allowed = (g, key) =>
  can(g.actor, "proj." + key, { projectId: g.projectId });
export function requireRight(g, key) {
  check(allowed(g, key), 403, "Project permission required");
}
export function options(g) {
  const { s, actor } = g;
  const scoped = (code) => can(actor, "proj.project.view", { projectId: code });
  const partners = s
    .all(
      "SELECT project_id,code,name,details FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL ORDER BY name",
      s.c,
    )
    .filter((p) => scoped(p.project_id))
    .map((p) => ({
      code: p.code,
      name: p.name,
      kind: JSON.parse(p.details).kind,
    }));
  const users = s
    .all(
      "SELECT id,name FROM iam_users WHERE company_id=? AND deleted_at IS NULL ORDER BY name",
      s.c,
    )
    .map((u) => ({ ...u, roles: s.person(u.id).roles.map((r) => r.code) }));
  const rates = s
    .all(
      "SELECT DISTINCT project_id,rate_milli FROM mdm_gst_codes WHERE company_id=? AND effective_from<=? AND (effective_to IS NULL OR effective_to>=?) ORDER BY rate_milli",
      s.c,
      today(g.deps),
      today(g.deps),
    )
    .filter((p) => scoped(p.project_id));
  const branches = s
    .all(
      "SELECT code,place FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY place",
      s.c,
    )
    .filter((p) => scoped(p.code))
    .map((p) => p.place);
  return {
    clients: partners.filter((p) => p.kind === "Customer"),
    consultants: partners.filter((p) => p.kind === "Consultant"),
    partners,
    users,
    branches: [...new Set(branches)],
    rates: [...new Set(rates.map((r) => r.rate_milli / 1000))],
    paymentTerms: s.all(
      "SELECT code,name FROM mdm_payment_terms WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY name",
      s.c,
    ),
    templates,
    checklists: CHECKLISTS,
    canPack: can(actor, "proj.baseline_pack.create"),
  };
}
export function setupCheck(p) {
  const missing = checkTerms(p.terms, p);
  if (Array.isArray(p.terms["Billing basis"])) {
    for (const problem of checkSchedule(
      stageTree(p.terms),
      p.contract.valuePaise,
    ).errors)
      if (!missing.includes(problem)) missing.push(problem);
  }
  const blocking = missing.filter(
    (m) =>
      !m.startsWith("Performance guarantee") && !m.startsWith("Consultant"),
  );
  return {
    missing,
    blocking,
    complete: Math.max(
      0,
      Math.round(
        ((12 -
          missing.filter((m) => !m.startsWith("Performance guarantee"))
            .length) /
          12) *
          100,
      ),
    ),
  };
}
const columns = {
  contractType: "contract_type",
  client: "client_code",
  consultant: "consultant",
  funding: "funding",
  contractNo: "contract_no",
  loaNo: "loa_no",
  loaDate: "loa_date",
  agreementDate: "agreement_date",
  startRule: "start_rule",
  startDays: "start_days",
  startNote: "start_note",
  dlpMonths: "dlp_months",
  ldSummary: "ld_summary",
  guaranteeForm: "guarantee_form",
  guaranteeValidTo: "guarantee_valid_to",
  advanceInterest: "advance_interest",
  recoveryBand: "recovery_band",
  retentionRelease: "retention_release",
  billCycle: "bill_cycle",
  paymentDays: "payment_days",
  paymentTerm: "payment_term",
  priceBasis: "price_basis",
  annuityYears: "annuity_years",
  maintenance: "maintenance",
  revisedCompletion: "revised_completion",
};
const percentages = {
  guaranteePct: "guarantee_bp",
  mobAdvancePct: "advance_bp",
  retentionPct: "retention_bp",
  retentionLimitPct: "retention_limit_bp",
  gstPct: "gst_bp",
  deviationPct: "deviation_bp",
  supportPct: "support_bp",
  feePct: "fee_bp",
};
export function normalise(p) {
  const c = p.contract;
  check(
    object(c) &&
      [p.terms, p.team, p.setup].every((x) => x == null || object(x)),
    422,
    "Check the project contract",
  );
  check(
    [...Object.keys(columns), ...Object.keys(percentages)].every(
      (k) => empty(c[k]) || typeof c[k] === "number" || valid(c[k]),
    ),
    422,
    "Check contract fields",
  );
  if (c.contractValue != null && !c.valuePaise)
    check(
      /^\d+(?:\.\d{1,2})?$/.test(String(c.contractValue)),
      422,
      "Check the sale value",
    );
  if (c.stages != null) {
    check(
      Array.isArray(c.stages) && c.stages.every(object),
      422,
      "Check payment stages",
    );
    p.terms = {
      ...p.terms,
      "Payment stages": c.stages.map((r) => ({
        item: r.code,
        Name: r.name,
        Weight: String(r.weightPct ?? r.weight),
        Part: r.part || "Whole project",
      })),
    };
  }
  if (c.dlpMonths && !p.terms?.["Defect liability"])
    p.terms = {
      ...p.terms,
      "Defect liability": [
        {
          item: "Whole project",
          From: "Completion",
          Months: String(c.dlpMonths),
        },
      ],
    };
  if (
    Array.isArray(p.terms?.["Defect liability"]) &&
    p.terms["Defect liability"][0] &&
    !c.dlpMonths
  )
    c.dlpMonths = p.terms["Defect liability"][0].Months;
  if (Array.isArray(p.terms?.["Defect liability"]))
    check(p.terms["Defect liability"].every(object), 422, "Check defects");
  if (c.contractValue != null && !c.valuePaise)
    c.valuePaise = bp(c.contractValue);
  if (!c.completion) c.completion = c.scheduledCompletion;
  if (!c.start) c.start = appointed(c);
  p.terms ??= {};
  p.milestones ??= [];
  p.sites ??= [];
  p.team ??= {};
  p.setup ??= {};
  check(
    Array.isArray(p.milestones) &&
      Array.isArray(p.sites) &&
      p.milestones.every((m) => m && typeof m === "object") &&
      p.sites.every((s) => s && typeof s === "object"),
    422,
    "Invalid sites or milestones",
  );
  p.milestones = p.milestones.map((m) => ({
    ...m,
    planned:
      m.planned || m.plannedDate || plus(c.start, +m.months || 0, +m.days || 0),
    basis: m.basis || "Time from start",
  }));
  p.terms = synchronise(p);
  return p;
}
export function validate(g, p) {
  const {
    contract: c,
    basics: b,
    sites,
    team,
    terms,
    milestones,
  } = normalise(p);
  const o = options(g);
  check(!p.tenderId || valid(p.tenderId), 422, "Check award");
  check(
    !p.setup.template || valid(p.setup.template),
    422,
    "Choose a WBS template",
  );
  check(
    b &&
      validProject(b.code) &&
      [b.name, b.sector, b.location, b.branch].every(valid) &&
      Object.hasOwn(templates, b.type),
    422,
    "Check project details",
  );
  check(
    c &&
      Object.hasOwn(types, c.contractType) &&
      Number.isSafeInteger(c.valuePaise) &&
      c.valuePaise > 0 &&
      valid(c.contractNo),
    422,
    "Check contract type, number and sale value",
  );
  check(
    o.clients.some((a) => a.code === c.client),
    422,
    "Choose a client",
  );
  check(
    !c.consultant || o.consultants.some((a) => a.code === c.consultant),
    422,
    "Choose a consultant",
  );
  check(
    !c.funding || o.partners.some((a) => a.code === c.funding),
    422,
    "Choose a funding agency",
  );
  check(
    date(c.start) && date(c.completion) && c.completion >= c.start,
    422,
    "Completion must be on or after start",
  );
  check(
    [c.loaDate, c.agreementDate, c.guaranteeValidTo, c.revisedCompletion].every(
      (d) => !d || date(d),
    ) &&
      (!c.loaDate || c.loaDate <= c.start) &&
      (!c.agreementDate ||
        (c.agreementDate <= c.completion &&
          (!c.loaDate || c.agreementDate >= c.loaDate))) &&
      (!c.revisedCompletion || c.revisedCompletion >= c.completion),
    422,
    "Check contract dates",
  );
  check(
    !c.ldSummary ||
      [ldFrom(c.ldSummary).rate, ldFrom(c.ldSummary).cap].every(
        (v) => !v || percent(v),
      ),
    422,
    "Check LD percentages",
  );
  check(
    !c.guaranteeValidTo || !c.loaDate || c.guaranteeValidTo >= c.loaDate,
    422,
    "Check guarantee validity",
  );
  check(
    !c.startRule ||
      ["LOA", "Fixed date", "Site handover", "Written order"].includes(
        c.startRule,
      ),
    422,
    "Check start rule",
  );
  check(
    c.startRule !== "LOA" ||
      (c.loaDate &&
        integer(c.startDays, 3650) &&
        (appointed(c) === c.start || valid(c.startNote))),
    422,
    "Explain the adjusted start date",
  );
  for (const k of Object.keys(percentages))
    check(
      empty(c[k]) || percent(c[k]),
      422,
      "Percentages must be from 0 to 100",
    );
  for (const k of ["paymentDays", "annuityYears", "dlpMonths", "startDays"])
    check(empty(c[k]) || integer(c[k], 3650), 422, "Check period");
  check(
    empty(c.paymentTerm) ||
      o.paymentTerms.some((x) => x.code === c.paymentTerm),
    422,
    "Choose an active payment term",
  );
  check(
    empty(c.gstPct) || o.rates.includes(+c.gstPct),
    422,
    "Select a dated GST rate",
  );
  for (const [k, role] of [
    ["manager", ["PM"]],
    ["director", ["DIR", "PD"]],
  ])
    check(
      !team[k] ||
        o.users.some(
          (u) => u.id === team[k] && role.some((r) => u.roles.includes(r)),
        ),
      422,
      "Choose the project team",
    );
  check(
    new Set(sites.filter((r) => r.id).map((r) => r.id)).size ===
      sites.filter((r) => r.id).length,
    422,
    "Duplicate site",
  );
  check(
    sites.length > 0 &&
      sites.length <= 50 &&
      sites.every(
        (x) =>
          valid(x.name) &&
          ((!x.radius && empty(x.lat) && empty(x.lng)) ||
            (!empty(x.lat) &&
              !empty(x.lng) &&
              Math.abs(+x.lat) <= 90 &&
              Math.abs(+x.lng) <= 180 &&
              integer(x.radius, 50000) &&
              +x.radius > 0)),
      ),
    422,
    "Check site pin and radius",
  );
  validateMilestones(c, milestones);
  for (const [title, entry] of Object.entries(terms)) {
    if (title === "refs") {
      check(
        object(entry) &&
          Object.entries(entry).every(
            ([k, v]) => titles.includes(k) && (!v || valid(v)),
          ),
        422,
        "Check clause references",
      );
      continue;
    }
    if (entry === absent) continue;
    if (
      [
        "Payment stages",
        "Billing basis",
        "Defect liability",
        "Points to raise",
      ].includes(title)
    )
      check(Array.isArray(entry), 422, "Check " + title);
    check(
      titles.includes(title) && typeof entry === "object" && entry !== null,
      422,
      "Check clause title",
    );
    for (const row of Array.isArray(entry) ? entry : [entry]) {
      check(
        row &&
          typeof row === "object" &&
          (!Array.isArray(entry) || valid(row.item)),
        422,
        "Enter " + title,
      );
      for (const [k, v] of Object.entries(row)) {
        check(
          typeof v === "string" &&
            v.length <= 1000 &&
            /^[a-zA-Z0-9 %&()./-]+$/.test(k),
          422,
          "Check " + title,
        );
        if (
          [
            "Percent",
            "Weight",
            "Plus",
            "Minus",
            "Support",
            "Fee",
            "Limit",
          ].includes(k) &&
          v
        )
          check(percent(v), 422, "Check " + title + " percentage");
      }
      if (title === "Points to raise")
        check(
          ["Open", "Raised", "Answered"].includes(row.Status) &&
            (!row.Date || date(row.Date)),
          422,
          "Check point status and date",
        );
      if (title === "Defect liability")
        check(
          integer(row.Months, 1200) &&
            ["Completion", "Handover"].includes(row.From) &&
            (!row.Handover || date(row.Handover)),
          422,
          "Check defects period",
        );
      if (title === "Payment stages")
        check(
          valid(row.Name) && valid(row.Part) && percent(row.Weight),
          422,
          "Check payment stages",
        );
      if (title === "Billing basis")
        check(
          [
            "Stage-wise % of work",
            "Area rate",
            "Milestone payment",
            "BOQ item rate",
          ].includes(row.Basis) &&
            /^\d+(?:\.\d{1,2})?$/.test(row.Value) &&
            bp(row.Value) > 0,
          422,
          "Check billing part",
        );
    }
  }
  for (const key of ["Payment stages", "Billing basis", "Defect liability"])
    if (Array.isArray(terms[key]))
      check(
        new Set(terms[key].map((r) => (r.Part || "") + ":" + r.item)).size ===
          terms[key].length,
        422,
        "Duplicate " + key,
      );
  const parts = terms["Billing basis"],
    stages = terms["Payment stages"];
  if (Array.isArray(parts) && Array.isArray(stages)) {
    check(
      stages.every((r) => parts.some((part) => part.item === r.Part)),
      422,
      "Check stage package",
    );
    check(
      parts
        .filter((p) => p.Basis === "Stage-wise % of work")
        .every((p) => stages.some((r) => r.Part === p.item)),
      422,
      "Add payment stages for each stage-wise part",
    );
  }
  if (Array.isArray(parts) && parts.length) {
    const validation = checkSchedule(stageTree(terms), c.valuePaise);
    check(!validation.errors.length, 422, validation.errors[0]);
  }
  const errors = checkTerms(terms, p).filter(
    (x) => x.startsWith("Payment stages") || x.startsWith("Parts must"),
  );
  check(!errors.length, 422, errors[0]);
  return o.clients.find((a) => a.code === c.client).name;
}
export function projectData(g) {
  const {
    s,
    projectId: id,
    projects: [r],
  } = g;
  const list = (t) => rows(s, "proj_" + t, id);
  const a = list("contracts")[0];
  if (!a) return null;
  const c = {
    valuePaise: r.value_paise,
    start: r.start_date,
    completion: r.end_date,
  };
  for (const [k, col] of Object.entries(columns))
    if (a[col] != null) c[k] = a[col];
  for (const [k, col] of Object.entries(percentages))
    if (a[col] != null) c[k] = a[col] / 100;
  const records = list("records"),
    fences = list("geofences");
  const milestones = list("milestones")
    .filter((m) =>
      records.some((r) => r.id === m.record_id && r.kind === "MILESTONE"),
    )
    .map((m) => {
      const d = records.find((x) => x.id === m.record_id);
      return {
        id: d.id,
        code: d.reference,
        name: d.title,
        planned: d.due_on,
        actual: m.actual,
        contractual: !!m.contractual,
        paymentLinked: !!m.payment_linked,
        basis: m.basis,
        target: m.target,
        months: m.months_milli == null ? null : m.months_milli / 1000,
        days: m.days,
        plannedPaise: m.planned_paise,
        plannedPct: m.planned_bp == null ? null : m.planned_bp / 100,
        withheldPct: m.withheld_bp == null ? absent : m.withheld_bp / 100,
        withheldPaise: m.withheld_paise,
        release: m.release_rule,
      };
    })
    .sort((x, y) => x.planned.localeCompare(y.planned));
  const sites = list("sites").map((x) => {
    const f = fences.find((v) => v.site_id === x.id);
    return {
      id: x.id,
      name: x.name,
      lat: f?.lat_micro == null ? "" : f.lat_micro / 1e6,
      lng: f?.lng_micro == null ? "" : f.lng_micro / 1e6,
      radius: f?.radius_m,
      pin: x.pin_code ?? "",
      state: x.state_code ?? "",
    };
  });
  return {
    id,
    version: a.version,
    tenderId: a.tender_id,
    basics: {
      code: id,
      name: r.name,
      location: r.place,
      pin: r.pin_code ?? "",
      state: r.state_code ?? "",
      sector: a.sector,
      type: a.project_type,
      branch: a.branch,
    },
    contract: c,
    terms: JSON.parse(a.terms || "{}"),
    sites,
    milestones,
    consultantFence: a.consultant_fence !== 0,
    team: { manager: a.manager, director: a.director },
    setup: JSON.parse(a.settings),
    approval: a.approval,
    lifecycle: a.lifecycle,
    originalPaise: a.original_paise,
    done: r.done,
    defects: list("defects"),
    guarantees: list("guarantees"),
  };
}
export function saveSetup(
  g,
  p,
  old = null,
  lifecycle = "Setup",
  approval = "DRAFT",
) {
  const {
    s,
    projectId: id,
    projects: [project],
  } = g;
  const client = validate(g, p);
  const { basics: b, contract: c, team, terms } = p,
    ld = ldFrom(c.ldSummary);
  const list = (t) => rows(s, "proj_" + t, id);
  const fields = {
    project_id: id,
    project_type: b.type,
    sector: b.sector,
    branch: b.branch,
    tender_id: p.tenderId || null,
    manager: team.manager || null,
    director: team.director || null,
    consultant_fence: p.consultantFence === false ? 0 : 1,
    settings: JSON.stringify(p.setup),
    terms: JSON.stringify(terms),
    original_paise:
      old?.approval === "APPROVED" ? old.original_paise : c.valuePaise,
    approval,
    lifecycle,
    ld_bp: ld.rate ? bp(ld.rate) : null,
    ld_cap_bp: ld.cap ? bp(ld.cap) : null,
    security_bp: terms["Security deposit"]?.Percent
      ? bp(terms["Security deposit"].Percent)
      : null,
    security_limit_bp: terms["Security deposit"]?.Limit
      ? bp(terms["Security deposit"].Limit)
      : null,
    quantity_variation: JSON.stringify(terms["Quantity variation"] || null),
  };
  for (const [k, col] of Object.entries(columns))
    fields[col] = empty(c[k]) ? null : c[k];
  for (const [k, col] of Object.entries(percentages))
    fields[col] = empty(c[k]) ? null : bp(c[k]);
  s.save("proj_contracts", fields, old);
  const facts = {
    client,
    name: b.name,
    place: b.location,
    start_date: c.start,
    end_date: c.completion,
    value_paise: c.valuePaise,
    ...placeFields(s.db, b, project),
  };
  if (Object.keys(facts).some((k) => facts[k] !== project[k]))
    s.save("proj_projects", facts, project);
  const sync = synchronizer(s, id);
  const items = (k) => (Array.isArray(terms[k]) ? terms[k] : []);
  sync(
    "defects",
    items("Defect liability").map((d) => ({
      part: d.item,
      months: +d.Months,
      starts_from: d.From,
      handover: d.Handover || null,
      release_text: d.Release || null,
      release_bp: d["Release percent"] ? bp(d["Release percent"]) : null,
      ends_on:
        plus(
          d.From === "Completion"
            ? c.revisedCompletion || c.completion
            : d.Handover,
          +d.Months,
        ) || null,
      status:
        d.From === "Handover" && !d.Handover ? "Awaiting handover" : "Active",
    })),
    ["part"],
  );
  sync(
    "payment_parts",
    items("Billing basis").map((r, ordinal) => ({
      ordinal,
      area_milli: +r.Area || null,
      rate_paise: +r.Rate || null,
      name: r.item,
      amount_paise: bp(r.Value),
      basis: r.Basis,
      template: r.Template || null,
    })),
    ["name"],
  );
  const amounts = new Map(
    stageTree(terms).flatMap((p) =>
      pricedStages(p).map((r) => [p.name + "." + r.code, r.amountPaise]),
    ),
  );
  sync(
    "payment_stages",
    items("Payment stages").map((r, ordinal) => ({
      ordinal,
      parent_code: r.Parent || null,
      weight_units: +r.Units || null,
      target_on: r.Target || null,
      amount_paise: amounts.get(r.Part + "." + r.item) ?? null,
      part: r.Part,
      code: r.item,
      name: r.Name,
      weight_bp: bp(r.Weight),
      wbs: r.WBS || null,
      proof: r.Proof || null,
      ...tenderColumns(r),
    })),
    ["part", "code"],
  );
  // Client billing keeps the other guarantees, and this one too once the bank changed it
  // (ERP-140). The terms of the contract never undo that.
  const guarantee = terms["Performance guarantee"],
    kept = s.all(
      "SELECT number,bank,source FROM proj_guarantees WHERE company_id=? AND project_id=? AND kind='PERFORMANCE' AND (deleted_at IS NULL OR returned_on IS NOT NULL)",
      s.c,
      id,
    );
  sync(
    "guarantees",
    c.guaranteePct && !kept.some((x) => x.source === "REGISTER")
      ? [
          {
            number: guarantee?.Number || "Performance guarantee",
            bank: guarantee?.Bank || kept[0]?.bank || null,
            amount_paise: share(c.valuePaise, c.guaranteePct),
            valid_to: c.guaranteeValidTo || null,
          },
        ]
      : [],
    ["number"],
  );
  const sites = list("sites");
  const pins = p.sites.map((site, i) => {
    let x = sites.find((y) => y.id === site.id) || sites[i];
    check(!site.id || x?.id === site.id, 422, "Check site reference");
    const siteId =
      x?.id ||
      s.save("proj_sites", {
        project_id: id,
        code: id + "-SITE-" + (i + 1),
        name: site.name,
        ...placeFields(s.db, site),
      });
    if (x) {
      const changes = { name: site.name, ...placeFields(s.db, site, x) };
      if (Object.keys(changes).some((k) => changes[k] !== x[k]))
        s.save("proj_sites", changes, x);
    }
    return {
      site_id: siteId,
      lat_micro: site.radius ? Math.round(site.lat * 1e6) : null,
      lng_micro: site.radius ? Math.round(site.lng * 1e6) : null,
      radius_m: +site.radius || null,
    };
  });
  sync("geofences", pins, ["site_id"]);
  saveMilestones(g, p, approval);
  return { id, approval };
}
export function baseline(g, clauses) {
  requireRight(g, "baseline_pack.create");
  const { s, projectId: id } = g;
  check(
    Array.isArray(clauses) &&
      clauses.every(
        (r) =>
          (titles.includes(r?.title) ||
            /^Payment stages \d+$/.test(r?.title)) &&
          typeof r.summary === "string" &&
          r.summary.length < 50000,
      ),
    422,
    "Check clauses",
  );
  const terms = fromClauses(clauses),
    contract = projectData(g);
  check(
    contract &&
      JSON.stringify(toClauses(terms)) ===
        JSON.stringify(toClauses(contract.terms)),
    422,
    "Clauses must match project terms",
  );
  let pack = rows(s, "proj_records", id).find(
    (d) => d.kind === "PACK" && d.state === "APPROVED",
  );
  if (!pack) {
    const record = {
      project_id: id,
      kind: "PACK",
      reference: "BL-SETUP",
      title: "Commercial baseline",
      description: contract.contract.contractNo,
      due_on: contract.contract.start,
      stage: 0,
      category: "Contract",
      progress_state: "OPEN",
      state:
        contract.approval === "APPROVED"
          ? "ACTIVE"
          : contract.approval === "SUBMITTED"
            ? "SETUP"
            : "DRAFT",
      featured: 0,
      owner_id: s.me,
      amount_paise: contract.contract.valuePaise,
    };
    const prior = rows(s, "proj_records", id).find(
      (d) => d.reference === record.reference,
    );
    pack = prior || { id: s.save("proj_records", record) };
    if (
      prior &&
      contract.approval === "DRAFT" &&
      (record.amount_paise !== prior.amount_paise ||
        record.description !== prior.description ||
        record.due_on !== prior.due_on)
    )
      s.save("proj_records", record, prior);
  }
  const prior = s.all(
    "SELECT * FROM proj_clauses WHERE company_id=? AND project_id=? AND pack_id=?",
    s.c,
    id,
    pack.id,
  );
  for (const r of prior)
    if (
      !r.deleted_at &&
      contract.approval === "DRAFT" &&
      !toClauses(terms).some((c) => c.title === r.title)
    )
      s.save("proj_clauses", { deleted_at: new Date().toISOString() }, r);
  for (const { title, ref, summary } of toClauses(terms)) {
    const r = prior.find((x) => x.title === title);
    if (r && !r.deleted_at && r.summary === summary && r.ref === ref) continue;
    check(!r || contract.approval === "DRAFT", 409, "Baseline is locked");
    s.save(
      "proj_clauses",
      {
        project_id: id,
        pack_id: pack.id,
        title,
        ref,
        summary,
        deleted_at: null,
      },
      r,
    );
  }
  return { id: pack.id };
}

export function validateMilestones(c, milestones) {
  check(
    milestones.length <= 200 &&
      new Set(milestones.map((m) => m.code)).size === milestones.length,
    422,
    "Duplicate milestone code",
  );
  for (const m of milestones) {
    check(
      [m.contractual, m.paymentLinked].every(
        (v) => v == null || typeof v === "boolean",
      ) && [m.target, m.release].every((v) => !v || valid(v)),
      422,
      "Check milestone terms",
    );
    check(
      valid(m.name) &&
        valid(m.code) &&
        date(m.planned) &&
        m.planned >= c.start &&
        m.planned <= (c.revisedCompletion || c.completion) &&
        (!m.actual || (date(m.actual) && m.actual >= c.start)),
      422,
      "Check milestone and dates",
    );
    check(
      ["Time from start", "Share of contract value", "Deliverable"].includes(
        m.basis,
      ) &&
        [m.plannedPct, m.withheldPct].every(
          (v) => empty(v) || v === absent || percent(v),
        ) &&
        (empty(m.plannedPaise) || integer(m.plannedPaise, c.valuePaise)) &&
        (empty(m.months) || (+m.months >= 0 && +m.months <= 2400)) &&
        (empty(m.days) || integer(m.days, 73000)),
      422,
      "Check milestone basis and amounts",
    );
  }
}
// What the tender's schedule says of a line (ERP-148), beside what Step 11 pays by.
const tenderColumns = (r) => ({
  level: r.Level || null,
  annexure_ref: r.Annexure || null,
  sno: r["S No"] || null,
  weight_mode: r.Mode || null,
  basis_note: r.Note || null,
  pro_rata_allowed: r["Pro rata"] ? +(r["Pro rata"] === "Yes") : null,
  pro_rata_unit: r["Pro rata unit"] || null,
  evidence_json: r.Evidence ? JSON.stringify(r.Evidence.split(",")) : null,
  own_line: r.Own ? 1 : 0,
});
function synchronizer(s, id) {
  return sync;
  function sync(table, values, keys) {
    const prior = s.all(
      "SELECT * FROM proj_" + table + " WHERE company_id=? AND project_id=?",
      s.c,
      id,
    );
    for (const v of values) {
      const x = prior.find((x) => keys.every((k) => x[k] === v[k]));
      const data = { ...v, project_id: id, deleted_at: null };
      if (!x || Object.entries(data).some(([k, val]) => x[k] !== val))
        s.save("proj_" + table, data, x);
    }
    for (const x of prior)
      if (
        !x.deleted_at &&
        !(
          table === "milestones" &&
          s.find("proj_records", x.record_id)?.kind === "PAYMENT_STAGE"
        ) &&
        !(table === "guarantees" && x.source === "REGISTER") &&
        !values.some((v) => keys.every((k) => v[k] === x[k]))
      )
        s.save("proj_" + table, { deleted_at: new Date().toISOString() }, x);
  }
}
export function saveMilestones(g, p, approval) {
  const { s, projectId: id } = g,
    { contract: c, team } = p;
  const sync = synchronizer(s, id),
    list = (t) => rows(s, "proj_" + t, id);
  const docs = list("records"),
    details = list("milestones");
  const milestones = p.milestones.map((m) => {
    const current = docs.find((r) => r.reference === m.code);
    check(!current || current.kind === "MILESTONE", 409, "Reference in use");
    const info = { title: m.name, due_on: m.planned };
    let record_id = current?.id;
    if (!current)
      record_id = s.save("proj_records", {
        ...info,
        project_id: id,
        kind: "MILESTONE",
        reference: m.code,
        description: m.target || m.name,
        owner_id: team.manager || s.me,
        state: approval === "APPROVED" ? "ACTIVE" : "SETUP",
        stage: 0,
        category: m.code.startsWith("F-") ? "Fortnightly" : "Programme",
        progress_state: m.actual ? "DONE" : "OPEN",
        featured: 0,
      });
    else if (
      current.title !== m.name ||
      current.due_on !== m.planned ||
      (m.actual && current.progress_state !== "DONE") ||
      (current.state === "SETUP" && approval === "APPROVED")
    )
      s.save(
        "proj_records",
        {
          ...info,
          progress_state: m.actual ? "DONE" : current.progress_state,
          state:
            current.state === "SETUP" && approval === "APPROVED"
              ? "ACTIVE"
              : current.state,
        },
        current,
      );
    const held = !empty(m.withheldPct) && m.withheldPct !== absent;
    return {
      record_id,
      actual: m.actual || null,
      contractual: +!!m.contractual,
      payment_linked: +!!m.paymentLinked,
      basis: m.basis,
      target: m.target || null,
      months_milli: empty(m.months) ? null : Math.round(+m.months * 1000),
      days: empty(m.days) ? null : +m.days,
      planned_bp: empty(m.plannedPct) ? null : bp(m.plannedPct),
      planned_paise: empty(m.plannedPct)
        ? m.plannedPaise || null
        : share(c.valuePaise, m.plannedPct),
      withheld_bp: held ? bp(m.withheldPct) : null,
      withheld_paise: held ? share(c.valuePaise, m.withheldPct) : null,
      release_rule: m.release || null,
    };
  });
  for (const d of details)
    if (
      !milestones.some((m) => m.record_id === d.record_id) &&
      docs.some((x) => x.id === d.record_id && x.kind === "MILESTONE")
    ) {
      const doc = docs.find((x) => x.id === d.record_id);
      check(doc.state === "SETUP", 409, "Cannot remove an active milestone");
      s.save("proj_records", { deleted_at: new Date().toISOString() }, doc);
    }
  sync("milestones", milestones, ["record_id"]);
}
