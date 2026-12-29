import { wbsRefFor } from "../../../client/modules/est/wbsRef.js";
import { setting } from "./settings.js";
import { keptOf } from "../mdm/ohpProfiles.js";
import { costDefaults, profileOf } from "./ohp.js";
import { reviewData } from "./review.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { today } from "../updates/store.js";
import { taxBook } from "../mdm/tax.js";
import {
  linesOf,
  subtotal,
  allocations,
  allocate,
  categories,
} from "./provision.js";
import { records } from "./service.js";
import { allowed, integer } from "./sheets.js";
import { workflow } from "../../platform/workflow/service.js";

export function terms(g, b, existing) {
  const {
    projectId: p,
    title,
    region,
    due,
    basisDay = today(g.deps),
    tender = "",
    gstCode = "",
  } = b;
  check(
    valid(title) &&
      valid(region) &&
      region.length <= 60 &&
      date(basisDay) &&
      date(due) &&
      due >= basisDay &&
      (!tender || valid(tender)),
    422,
    "Check title, region and dates",
  );
  const ohp = existing ? null : profileOf(g, p, basisDay),
    old = setting(g.s, "est.addons.default"),
    profile = ohp
      ? { version: ohp.revision, value: costDefaults(ohp) }
      : old;
  const settings = {
    tender,
    gstCode,
    ...(!existing
      ? {
          ...(ohp && { ohp: keptOf(ohp) }),
          profileVersion: profile?.version || 0,
          gstTreatment: setting(g.s, "est.gst.treatment")?.value || "CREDIT",
          profit: profile?.value.profit || 0,
        }
      : {}),
  };
  for (const k of ["overhead", "contingency", "escalation"]) {
    const initial = existing?.[k] ?? profile?.value[k] ?? 0;
    const v = b[k] ?? initial;
    if (v !== initial) {
      check(
        valid(b.reason),
        422,
        "Give a reason for changing the cost profile",
      );
      settings.reason = b.reason.trim();
    }
    check(integer(v, 0, 100000), 422, "Percentages must be between 0 and 100");
    check(!v || allowed(g, p, "estimate.cost"), 403, "Cost access denied");
    settings[k] = v;
  }
  if (gstCode) {
    const tax = taxBook(g.s, p, basisDay).current.get(gstCode);
    check(
      tax && !tax.closed,
      422,
      "Select a valid GST rate for the basis date",
    );
  }
  return {
    basisDay,
    region: region.trim(),
    title: title.trim(),
    due,
    settings,
  };
}
export function taxes(g, day = today(g.deps)) {
  check(date(day), 422, "Check the basis date");
  return g.projects.flatMap((p) =>
    [...taxBook(g.s, p.code, day).current.values()]
      .filter((t) => !t.closed)
      .map((t) => ({ project: p.code, code: t.code, rate: t.rate })),
  );
}
export function snapshot(s, r, revision = r.revision, lines = linesOf(r)) {
  const items = lines.map(
    ({ code, wbs_code, title, unit, quantity_milli, rate_paise }) => ({
      code,
      wbs_code,
      title,
      unit,
      quantity_milli,
      rate_paise,
    }),
  );
  return s.save("est_versions", {
    project_id: r.project_id,
    estimate_id: r.id,
    revision,
    snapshot: JSON.stringify({ items, selling: r.selling_paise }),
  });
}
export function versions(g, r) {
  const show = allowed(g, r.project_id, "estimate.cost");
  const old = g.s
    .all(
      "SELECT revision,snapshot FROM est_versions WHERE company_id=? AND estimate_id=? AND deleted_at IS NULL ORDER BY revision DESC",
      g.s.c,
      r.id,
    )
    .map((x) => ({ revision: x.revision, ...JSON.parse(x.snapshot) }));
  return [
    { revision: r.revision, items: linesOf(r), selling: r.selling_paise },
    ...old,
  ].map((v) => ({
    revision: v.revision,
    count: v.items.length,
    ...(show ? { selling: v.selling } : {}),
    items: v.items.map(
      ({ code, wbs_code, title, unit, quantity_milli, rate_paise }) => ({
        code,
        wbs_code,
        title,
        unit,
        quantity: quantity_milli,
        ...(show ? { rate: rate_paise } : {}),
      }),
    ),
  }));
}
export function summaries(g) {
  return records(g, true)
    .rows.filter((r) => r.kind === "ESTIMATE")
    .map((r) => ({
      id: r.id,
      code: r.source_code,
      title: r.title,
      project: r.project_id,
      revision: r.revision,
      state: r.state,
      version: r.version,
    }));
}
export function target(g, id) {
  check(valid(id), 422, "Choose an estimate");
  const r = records(g, true).rows.find(
    (r) => r.id === id && r.kind === "ESTIMATE",
  );
  check(r, 404, "Estimate unavailable");
  return r;
}
export function resourceSummary(g, r) {
  const rows = new Map(),
    show = allowed(g, r.project_id, "estimate.cost");
  for (const i of linesOf(r)) {
    if (!i.analysis_id) continue;
    const resources = g.s.all(
      "SELECT * FROM est_resources WHERE company_id=? AND project_id=? AND analysis_id=? AND deleted_at IS NULL",
      g.s.c,
      r.project_id,
      i.analysis_id,
    );
    for (const line of resources) {
      const key = JSON.stringify([line.label, line.unit]);
      const row = rows.get(key) || {
        label: line.label,
        unit: line.unit,
        quantity: 0,
        ...(show ? { amount: 0 } : {}),
      };
      row.quantity += Math.round(
        (i.quantity_milli *
          line.quantity_milli *
          (1 + line.waste_pct_milli / 100000)) /
          1000,
      );
      if (show)
        row.amount += Math.round((i.quantity_milli * line.amount_paise) / 1000);
      rows.set(key, row);
    }
  }
  return {
    rows: [...rows.values()],
    ...(show
      ? {
          allocations: allocations(g.s, r).map((a) => ({
            category: a.category,
            amount: a.amount_paise,
          })),
        }
      : {}),
  };
}
export function importRows(g, r, b) {
  check(
    Array.isArray(b.rows) && b.rows.length > 0 && b.rows.length <= 500,
    422,
    "Import 1 to 500 rows",
  );
  const codes = new Set(linesOf(r).map((i) => i.code.toUpperCase()));
  return b.rows.map((row, i) => {
    check(
      row &&
        [row.code, row.title, row.unit].every(valid) &&
        integer(row.quantity, 1) &&
        (row.rate == null || integer(row.rate, 1, 100000000)) &&
        Number.isSafeInteger(row.quantity * (row.rate || 0)),
      422,
      "Check BOQ line " + (i + 1),
    );
    check(
      row.rate == null || allowed(g, r.project_id, "estimate.cost"),
      403,
      "Cost access denied",
    );
    const code = row.code.trim();
    check(!codes.has(code.toUpperCase()), 422, "Duplicate BOQ code " + code);
    codes.add(code.toUpperCase());
    return {
      code,
      title: row.title.trim(),
      unit: row.unit.trim(),
      quantity_milli: row.quantity,
      client_rate_paise: row.rate ?? null,
      rate_paise: row.rate ?? null,
      markup_milli: 0,
    };
  });
}
export function revise(g, b, action, key) {
  const { s } = g,
    r = target(g, b.id),
    p = r.project_id,
    old = s.find("est_documents", r.id);
  check(
    r.version === b.version && ["DRAFT", "RETURNED"].includes(r.state),
    409,
    "Estimate locked or changed",
  );
  if (action === "submit") {
    const review = reviewData(g, r);
    check(review.complete, 409, "Complete all five review checks first");
    check(
      linesOf(r).length && linesOf(r).every((i) => !i.unpriced && !i.stale),
      422,
      "Price all items and update stale rates first",
    );
    if (r.state === "RETURNED") {
      const flow = workflow(g.deps),
        task = flow.protocol(g.actor, { docType: "EST_ESTIMATE", docId: r.id });
      flow.transition(
        g.actor,
        task.instanceId,
        "resubmit",
        { comment: b.note || "" },
        key,
      );
      return { id: r.id };
    }
    check(!b.note || valid(b.note));
    s.save(
      "est_documents",
      {
        state: "SUBMITTED",
        settings: JSON.stringify({
          ...r.settings,
          submissionNote: b.note || "",
        }),
      },
      old,
    );
    const evidence = s.find("est_reviews", review.reviewId);
    s.save("est_reviews", { estimate_version: r.version + 1 }, evidence);
    workflow(g.deps).submit(
      g.actor,
      {
        projectId: p,
        docType: "EST_ESTIMATE",
        docId: r.id,
        docNo: r.doc_no,
        amount: r.selling_paise,
      },
      key,
    );
    return { id: r.id };
  }
  const lines = linesOf(r),
    changes = { revision: r.revision + 1 };
  if (action === "import") {
    const rows = importRows(g, r, b);
    check(["check", "add"].includes(b.action), 422, "Select an import step");
    if (b.action === "check")
      return { count: rows.length, subtotal: subtotal(rows) };
    const code = Array.from({ length: 99 }, (_, i) =>
      String(i + 1).padStart(2, "0"),
    ).find((code) => !r.sections.some((section) => section.code === code));
    check(code, 422, "No free BOQ section");
    const used = new Set(lines.map((i) => i.wbs_code));
    for (const [index, item] of rows.entries()) {
      let position = index + 1;
      const ref = () =>
        wbsRefFor(p, { section: code, code: item.code, position });
      let wbs = ref();
      while (wbs.word === "Check" && used.has(wbs.code)) {
        position++;
        wbs = ref();
      }
      check(!used.has(wbs.code), 422, "Duplicate WBS code");
      used.add(wbs.code);
      item.wbs_code = wbs.code;
      item.position = lines.length + index + 1;
    }
    const section_id = s.save("est_sections", {
      project_id: p,
      estimate_id: r.id,
      code,
      title: "Client BOQ",
    });
    for (const item of rows)
      s.save("est_items", { project_id: p, section_id, ...item });
    lines.push(...rows);
  } else {
    const t = terms(g, b, r.settings);
    Object.assign(r.settings, t.settings);
    Object.assign(changes, {
      title: t.title,
      region: t.region,
      due_on: t.due,
      basis_day: t.basisDay,
      settings: JSON.stringify(r.settings),
    });
  }
  snapshot(s, r);
  const net = subtotal(lines),
    { overhead = 0, contingency = 0, escalation = 0 } = r.settings;
  changes.selling_paise = Math.round(
    lines.some((l) => l.pricing)
      ? net
      : (net * (100000 + overhead + contingency + escalation)) / 100000,
  );
  check(
    Number.isSafeInteger(changes.selling_paise),
    422,
    "Check estimate total",
  );
  s.save("est_documents", changes, old);
  const prior = allocations(s, r);
  if (prior.length)
    allocate(
      g,
      r,
      categories.map(
        (c) => prior.find((x) => x.category === c)?.amount_paise || 0,
      ),
      net,
    );
  const task = s.find("ui_work_items", r.id);
  if (task && changes.title)
    s.save(
      "ui_work_items",
      { detail: changes.title, due: changes.due_on },
      task,
    );
  return { id: r.id, revision: changes.revision };
}
