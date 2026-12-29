import { libraryFlag } from "../../../shared/rateSchedules.js";
import { isEnabled } from "../core/flags.js";
import { workItems } from "./sources.js";
import { compareWith } from "./scheduleCompare.js";
import { isDeepStrictEqual } from "node:util";
import { check, valid } from "../eng/validators.js";
import { integer } from "./sheets.js";
import { catalogue, sources, levels, lookup } from "./sources.js";
import { addons, setting } from "./settings.js";
import { waterfall } from "../mdm/ohpMath.js";
import { profileChoices, profileFor } from "./ohp.js";
import { can } from "../../platform/authz/index.js";
import { estimates } from "./service.js";
import { workflow } from "../../platform/workflow/service.js";
import { instant, today } from "../updates/store.js";
import { taxBook } from "../mdm/tax.js";
import { splitGst } from "../../../shared/gst.js";
export const groups = {
  MATERIAL: "Materials",
  PLANT_CONCRETE: "Plant concrete",
  LABOUR: "Labour",
  EQUIPMENT: "Machinery",
  OTHER: "Other",
};
export const chainFor = (scope) =>
  ({ "Standard library": "RA_DIR", Project: "RA_PM", Variation: "RA_COMMGR" })[
    scope
  ];
export function chain(g, p, name) {
  const def = g.s.one(
    `SELECT d.steps FROM wf_definitions d LEFT JOIN wf_activations a ON a.company_id=? AND a.chain=d.chain AND a.deleted_at IS NULL WHERE d.chain=? AND (d.company_id=? OR d.company_id IS NULL) AND d.deleted_at IS NULL AND (a.definition_id=d.id OR (a.id IS NULL AND d.active=1)) ORDER BY d.company_id DESC,d.revision DESC LIMIT 1`,
    g.s.c,
    name,
    g.s.c,
  );
  return JSON.parse(def?.steps || "[]").map((x) => ({
    label: x.label,
    name: g.s.role(x.role, p, g.s.me)?.name,
  }));
}
export const scale = (a, b, d = 100000) => {
  check([a, b, d].every(Number.isSafeInteger) && a >= 0 && b >= 0 && d > 0);
  const n = Number(
    (BigInt(a) * BigInt(b) + BigInt(Math.floor(d / 2))) / BigInt(d),
  );
  check(Number.isSafeInteger(n), 422, "Amount too large");
  return n;
};
export function breakdown(lines, settings) {
  const direct = lines.reduce((n, l) => n + l.amount, 0),
    basis = settings.basisMilli || 1000;
  const parts = Object.entries(groups).map(([type, label]) => {
    const amount = lines
      .filter(
        (l) => (Object.hasOwn(groups, l.type) ? l.type : "OTHER") === type,
      )
      .reduce((n, l) => n + l.amount, 0);
    return {
      type,
      label,
      amount,
      share: direct ? scale(amount, 1000, direct) / 10 : 0,
    };
  });
  let total = direct,
    pct = 0;
  // The lines of a profile stand on each other as the profile says. Older analyses
  // keep one sum of percentages on the direct cost.
  const kept = settings.ohp && waterfall(direct, settings.ohp.lines);
  if (kept) total = kept.totalPaise;
  const extras = kept
    ? kept.steps.map(({ amountPaise, ...l }) => ({
        ...l,
        key: l.kind,
        label: l.name,
        amount: amountPaise,
      }))
    : addons.map((key) => {
        pct += settings[key] || 0;
        const next = direct + scale(direct, pct),
          amount = next - total;
        total = next;
        return { key, amount };
      });
  return {
    parts,
    extras,
    direct,
    total,
    unit: scale(total, 1000, basis),
    cost: scale(direct, 1000, basis),
  };
}
export function components(g, p, b) {
  const { lines, day, region, gstTreatment = "CREDIT" } = b;
  check(
    ["CREDIT", "LOAD"].includes(gstTreatment) &&
      Array.isArray(lines) &&
      lines.length &&
      lines.length <= 200,
    422,
    "Check components and GST treatment",
  );
  const data = catalogue(g, p, day);
  return lines.map((l) => {
    check(
      l && integer(l.quantityMilli, 1) && integer(l.waste ?? 0, 0, 100000),
      422,
      "Check quantity and wastage",
    );
    const rate = l.rateId
      ? lookup(data, {
          itemId: l.rateId,
          projectId: p,
          region,
          cityCode: b.cityCode,
          date: day,
        })
      : null;
    check(
      !l.rateId ||
        (rate && data.some((x) => x.id === l.rateId && x.projectId === p)),
      422,
      "No library rate for this date",
    );
    const {
      name: label,
      unit,
      type,
      ratePaise,
    } = rate || { ...l, name: l.label };
    check(
      valid(label) &&
        valid(unit) &&
        (Object.hasOwn(groups, type) ||
          ["TRANSPORT", "SUBCONTRACT"].includes(type)) &&
        integer(ratePaise, 1, 1e12),
      422,
      "Check component name, unit and rate",
    );
    const price =
      gstTreatment === "LOAD" ? (rate?.gross ?? ratePaise) : ratePaise;
    const amount = scale(
      price,
      l.quantityMilli * (100000 + (l.waste || 0)),
      100000000,
    );
    return {
      rateId: rate?.id || null,
      label,
      unit,
      type,
      quantityMilli: l.quantityMilli,
      waste: l.waste || 0,
      ratePaise,
      amount,
      source: rate?.source || "Typed",
      sourceKind: rate?.sourceKind,
      month: rate?.month,
      region: rate?.region,
      gst: rate?.gst,
      gross: rate?.gross,
      hsn: rate?.hsn,
      level: rate?.level,
      withDiesel: rate?.withDiesel,
    };
  });
}
export function readLines(g, r) {
  const rates = catalogue(g, r.project_id, r.basis_day);
  return g.s
    .all(
      "SELECT * FROM est_resources WHERE company_id=? AND analysis_id=? AND deleted_at IS NULL ORDER BY created_at,id",
      g.s.c,
      r.id,
    )
    .map((l) => {
      const x = l.source_snapshot
        ? JSON.parse(l.source_snapshot)
        : rates.find((v) => v.id === l.rate_id);
      return {
        rateId: l.rate_id,
        label: l.label,
        unit: l.unit,
        quantityMilli: l.quantity_milli,
        waste: l.waste_pct_milli,
        ratePaise: l.rate_paise,
        amount: l.amount_paise,
        type: l.resource_type || x?.type || "OTHER",
        source: x?.source || "Typed",
        month: x?.month,
        sourceKind: x?.sourceKind,
        gst: x?.gst,
        gross: x?.gross,
        hsn: x?.hsn,
        region: x?.region,
        level: x?.level,
        withDiesel: x?.withDiesel,
      };
    });
}
const templates = {
  CONCRETE_M30: ["PLANT_CONCRETE", "LABOUR", "EQUIPMENT"],
  CONCRETE_M25: ["MATERIAL", "LABOUR", "EQUIPMENT"],
  REINFORCEMENT: ["MATERIAL", "LABOUR"],
  EARTHWORK: ["EQUIPMENT", "LABOUR"],
};
export function builder(g, id, b, action, key) {
  const { s, actor } = g,
    p = g.projects[0].code,
    ok = (k) => can(actor, k, { projectId: p });
  const r = id && id !== "new" ? s.find("est_documents", id) : null;
  check(
    !id || id === "new" || (r?.kind === "ANALYSIS" && r.project_id === p),
    404,
    "Analysis unavailable",
  );
  if (action === "read" && id === "new") {
    action = "start";
    b = {};
  }
  check(
    r || ["start", "recalculate", "save"].includes(action),
    404,
    "Analysis unavailable",
  );
  const masters = workItems(s, p);
  const profile = setting(s, "est.addons.default"),
    prior = r ? JSON.parse(r.settings) : {};
  const options = s.all(
    "SELECT id,source_code AS code,title,revision,settings FROM est_documents WHERE company_id=? AND project_id=? AND kind='ANALYSIS' AND state='RELEASED' AND deleted_at IS NULL ORDER BY revision DESC",
    s.c,
    p,
  );
  const sor = s.all(
    "SELECT i.id,i.code,i.unit,i.rate_paise,b.code edition,b.year_label year,b.state_code FROM ra_sor_items i JOIN ra_sor_books b ON i.book_id=b.id WHERE i.company_id=? AND i.project_id=? AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.company_wide=0 AND b.state='APPROVED'",
    s.c,
    p,
  );
  const editable = !r || ["DRAFT", "RETURNED"].includes(r.state);
  const info = {
    masters,
    canEdit: editable && ok("mdm.analyse.edit"),
    canSubmit: r && editable && ok("mdm.analyse.submit"),
    canAmend: r?.state === "RELEASED" && ok("mdm.analyse.amend"),
    templates: Object.keys(templates),
    copies: options.map((x) => ({
      id: x.id,
      title: x.title,
      code: x.code,
      workItem: JSON.parse(x.settings).workItem || x.title,
    })),
    sor,
    // The schedules of the company are found by their words, not listed here.
    companySchedules: isEnabled(
      g.deps.db,
      libraryFlag,
      g.deps.config.mode,
      s.c,
    ),
  };
  const start = action === "start";
  if (start) {
    check(info.canEdit, 403);
    if (b.copyId || b.bill) {
      const x = options.find((x) =>
        b.copyId
          ? x.id === b.copyId
          : (JSON.parse(x.settings).workItem || x.title) === b.bill,
      );
      check(x, 422, "No released bill of resources");
      const copy = builder(g, x.id, {}, "read"),
        ohp = profileFor(g, p, copy.day, { fresh: true });
      return {
        ...copy,
        ...info,
        // A copy starts with the percentages in force on its day.
        ...(ohp && {
          ohp,
          profileVersion: ohp.revision,
          ...breakdown(copy.lines, { ...copy, ohp }),
        }),
        ohpChoices: profileChoices(g, copy.day),
        id: null,
        state: "DRAFT",
        code: "New",
        version: 0,
        revision: 1,
      };
    }
    check(b.template == null || Object.hasOwn(templates, b.template));
  }
  const saved = action === "read" || action === "submit" || action === "amend";
  const day = saved ? r.basis_day : b.day || today(g.deps),
    region = saved ? r.region : b.region || p;
  const ohp = saved
    ? null
    : profileFor(g, p, day, {
        id: b.ohpId,
        prior: prior.ohp,
        fresh: !r,
        changes: b.ohpChanges,
      });
  const settings = saved
    ? prior
    : start
      ? {
          ...(ohp ? { ohp } : profile?.value),
          template: b.template,
          scope: "Project",
          unit: "m³",
          basisMilli: 1000,
          workItem: b.template,
          profileVersion: ohp?.revision ?? profile?.version ?? 0,
        }
      : {
          ...(ohp && { ohp }),
          scope: b.scope,
          workItem: b.workItem,
          unit: b.unit,
          basisMilli: b.basisMilli,
          level: b.level || "PROJECT",
          template: prior.template || b.template || "",
          profileVersion:
            ohp?.revision ?? prior.profileVersion ?? profile?.version ?? 0,
          sorId: b.sorId || "",
          sorPlace: b.sorPlace || "",
          gstCode: b.gstCode || "",
          cityCode: b.cityCode || "",
          costIndex: b.costIndex ?? 100000,
        };
  if (!saved && !start) {
    check(
      valid(b.title) &&
        valid(region) &&
        valid(settings.workItem) &&
        valid(settings.unit) &&
        integer(settings.basisMilli, 1) &&
        Object.hasOwn(
          { Project: 1, Variation: 1, "Standard library": 1 },
          settings.scope,
        ) &&
        levels.includes(settings.level) &&
        integer(settings.costIndex, 1, 1000000),
      422,
      "Check title, basis and scope",
    );
    if (b.workItemId) {
      const master = masters.find((m) => m.id === b.workItemId);
      check(master, 422, "Check work item");
      settings.workItemId = master.id;
      settings.workItem = master.name;
    }
    check(!settings.cityCode || valid(settings.cityCode));
    check(
      settings.level !== "CITY" || valid(settings.cityCode),
      422,
      "Choose a city",
    );
    settings.basis = settings.basisMilli / 1000 + " " + settings.unit;
    for (const k of ohp ? [] : addons) {
      settings[k] = b[k] ?? profile?.value[k] ?? 0;
      check(integer(settings[k], 0, 100000));
    }
  }
  const library = catalogue(g, p, day).filter((x) => x.projectId === p);
  const gstTreatment = saved ? r.gst_treatment : b.gstTreatment || setting(s,"est.gst.treatment")?.value || "CREDIT";
  const lines =
    start && !b.template
      ? []
      : saved && action !== "submit"
        ? readLines(g, r)
        : components(g, p, {
            day,
            region,
            gstTreatment,
            cityCode: settings.cityCode,
            lines: start
              ? templates[b.template]
                  .map((type) => library.find((x) => x.type === type))
                  .filter(Boolean)
                  .map((x) => ({ rateId: x.id, quantityMilli: 1000 }))
              : saved
                ? readLines(g, r)
                : b.lines,
          });
  const calc = breakdown(lines, settings);
  // A saved analysis keeps the comparison it was saved with.
  const compared =
    (saved && settings.compared) || compareWith(g, sor, settings, day);
  settings.compared = compared;
  const indexed = compared?.paise ?? null;
  const difference = indexed
    ? Math.round((calc.unit / indexed - 1) * 1000) / 10
    : null;
  const taxes = [...taxBook(s, p, day).current.values()].filter(
    (x) => !x.closed,
  );
  const tax = taxes.find((x) => x.code === settings.gstCode);
  check(!settings.gstCode || tax, 422, "Check output GST");
  const current = sources(g, {}).rows;
  for (const rate of library)
    rate.current = current.find((x) => x.code === rate.code)?.current;
  const checks = lines.flatMap((l, index) => {
    const old = library.find((x) => x.id === l.rateId);
    const now = current.find((x) => x.code === old?.code);
    const reason = !l.rateId
      ? "Typed"
      : l.type === "MATERIAL" && (!l.hsn || l.gst == null)
        ? l.gst == null
          ? "No GST set"
          : "HSN missing"
        : now &&
            (now.changed ||
              now.effective > old.effective ||
              now.currentMonth > old.month ||
              now.wageDate > old.effective)
          ? "Newer rate"
          : "";
    return reason ? [{ index, reason, label: l.label }] : [];
  });
  const data = {
    ...info,
    ...settings,
    ...calc,
    ohpChoices: info.canEdit ? profileChoices(g, day, settings.ohp) : [],
    day,
    region,
    library,
    lines,
    checks,
    difference,
    indexed,
    taxes,
    gross: tax ? splitGst(calc.unit, tax.rate, true).total : null,
    gstTreatment,
    title: saved ? r.title : b.title || b.template || "",
    code: r?.source_code || "New",
    id: r?.id,
    version: r?.version || 0,
    revision: r?.revision || 1,
    state: r?.state || "DRAFT",
    basisMilli: settings.basisMilli || 1000,
    unitName: settings.unit || settings.basis?.split(" ")[1] || "unit",
    workItem: settings.workItem || r?.title || "",
    chain: chain(g, p, chainFor(settings.scope)),
    calculatedAt: saved ? r.updated_at : instant(g.deps),
  };
  if (["read", "start", "recalculate"].includes(action)) return data;
  const amend = action === "amend",
    submit = action === "submit";
  check(
    amend ? info.canAmend : submit ? info.canSubmit : info.canEdit,
    403,
    "Analysis locked or permission denied",
  );
  check(!r || b.version === r.version, 409, "Analysis changed");
  if (amend)
    check(
      !s.one(
        "SELECT id FROM est_documents WHERE company_id=? AND project_id=? AND source_code=? AND revision>? AND deleted_at IS NULL",
        s.c,
        p,
        r.source_code,
        r.revision,
      ),
      409,
      "A newer version exists",
    );
  if (submit) {
    check(
      calc.unit === r.unit_paise &&
        isDeepStrictEqual(
          JSON.parse(JSON.stringify(lines)),
          JSON.parse(JSON.stringify(readLines(g, r))),
        ),
      409,
      "Rates changed. Recalculate and save first",
    );
    const flow = workflow(g.deps);
    if (r.state === "RETURNED") {
      const instance = flow.protocol(actor, {
        docType: "MDM_RATE_ANALYSIS",
        docId: id,
      });
      flow.transition(actor, instance.instanceId, "resubmit", {}, key);
    } else
      flow.submit(
        actor,
        {
          projectId: p,
          docType: "MDM_RATE_ANALYSIS",
          docId: id,
          docNo: r.doc_no,
          amount: calc.unit,
          scope: settings.scope,
        },
        key,
      );
    return { id };
  }
  if (!r || amend) {
    const created = estimates(g.deps, actor, p).document({
      kind: "ANALYSIS",
      title: data.title,
      region,
      basisDay: day,
      due: day,
      settings,
      revision: amend ? r.revision + 1 : 1,
      reference: amend ? r.source_code : undefined,
      computed: { lines, calc, gstTreatment },
    });
    return { id: created.id };
  }
  check(
    r.state !== "RETURNED" || settings.scope === prior.scope,
    409,
    "Keep the original approval scope",
  );
  s.save(
    "est_documents",
    {
      title: data.title,
      region,
      basis_day: day,
      settings: JSON.stringify(settings),
      gst_treatment: gstTreatment,
      direct_paise: calc.direct,
      unit_paise: calc.unit,
    },
    r,
  );
  for (const l of s.all(
    "SELECT * FROM est_resources WHERE company_id=? AND analysis_id=? AND deleted_at IS NULL",
    s.c,
    id,
  ))
    s.save("est_resources", { deleted_at: instant(g.deps) }, l);
  for (const l of lines) s.save("est_resources", resourceRow(p, id, l));
  return { id };
}
export const resourceRow = (project_id, analysis_id, l) => ({
  project_id,
  analysis_id,
  rate_id: l.rateId,
  label: l.label,
  unit: l.unit,
  quantity_milli: l.quantityMilli,
  waste_pct_milli: l.waste,
  rate_paise: l.ratePaise,
  amount_paise: l.amount,
  resource_type: l.type,
  source_snapshot: JSON.stringify(l),
});
