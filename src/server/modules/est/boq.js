import { workItems } from "./sources.js";
import { wbsRefFor } from "../../../client/modules/est/wbsRef.js";
import { check, valid } from "../eng/validators.js";
import { instant } from "../updates/store.js";
import { linesOf, subtotal } from "./provision.js";
import { components, scale, breakdown, readLines } from "./analysis.js";
import { integer } from "./sheets.js";
import { setting } from "./settings.js";
import { snapshot } from "./documents.js";
import { estimates } from "./service.js";

export function saveDraft(g, r, changes = {}) {
  const { s } = g;
  const old = s.find("est_documents", r.id);
  snapshot(s, r);
  const settings = { ...r.settings, ...changes };
  delete settings.baseline;
  const lines = s.all(
    "SELECT i.* FROM est_items i JOIN est_sections e ON i.section_id=e.id WHERE e.company_id=? AND e.estimate_id=? AND i.deleted_at IS NULL AND e.deleted_at IS NULL",
    s.c,
    r.id,
  );
  const selling = subtotal(lines);
  check(Number.isSafeInteger(selling));
  s.save(
    "est_documents",
    {
      selling_paise: selling,
      revision: r.revision + 1,
      settings: JSON.stringify(settings),
      gst_treatment: settings.gstTreatment || r.gst_treatment,
    },
    old,
  );
  return { id: r.id, revision: r.revision + 1 };
}
export function createEstimateVersion({ g, record: r, type = "Estimate" }) {
  check(["Estimate", "Tender"].includes(type), 422, "Choose a version type");
  const { s } = g;
  check(
    !s.one(
      "SELECT id FROM est_documents WHERE company_id=? AND project_id=? AND source_code=? AND revision>? AND deleted_at IS NULL",
      s.c,
      r.project_id,
      r.source_code,
      r.revision,
    ),
    409,
    "Newer version already exists",
  );
  const settings = { ...r.settings, type };
  delete settings.baseline;
  const doc = estimates(g.deps, g.actor, r.project_id).document({
    title: r.title,
    kind: "ESTIMATE",
    basisDay: r.basis_day,
    region: r.region,
    due: r.due_on,
    settings,
    revision: r.revision + 1,
    reference: r.source_code,
  });
  for (const sec of r.sections) {
    const section_id = s.save("est_sections", {
      project_id: r.project_id,
      estimate_id: doc.id,
      code: sec.code,
      title: sec.title,
    });
    for (const i of sec.items) {
      const fields = Object.fromEntries(
        [
          "project_id",
          "code",
          "title",
          "unit",
          "quantity_milli",
          "client_rate_paise",
          "analysis_id",
          "analysis_revision",
          "rate_paise",
          "markup_milli",
          "wbs_code",
          "work_item_id",
          "pricing",
          "position",
        ].map((k) => [k, i[k]]),
      );
      s.save("est_items", { ...fields, section_id });
    }
  }
  snapshot(s, { ...r, id: doc.id });
  s.save("est_documents", { selling_paise: subtotal(linesOf(r)) }, doc);
  return { id: doc.id };
}
export function importBoq(g, r, b) {
  check(
    Array.isArray(b.rows) &&
      b.rows.length &&
      b.rows.length <= 2000 &&
      typeof b.commit === "boolean" &&
      (b.replace == null || typeof b.replace === "boolean"),
    422,
    "Check up to 2,000 rows",
  );
  const { s } = g,
    p = r.project_id;
  const old = b.replace ? [] : linesOf(r);
  const seen = new Map(),
    refs = new Set(old.map((x) => x.wbs_code)),
    counts = new Map();
  const codeOf = (x) =>
    String(x?.code ?? x?.itemNumber ?? "")
      .trim()
      .toUpperCase();
  for (const x of [...old, ...b.rows])
    seen.set(codeOf(x), (seen.get(codeOf(x)) || 0) + 1);
  const masters = workItems(s, p);
  const sections = new Map(
    (b.replace ? [] : r.sections).map((x) => [x.code, x.id]),
  );
  for (const x of r.sections)
    if (!b.replace) counts.set(x.code, x.items.length);
  const rows = b.rows.map((x, n) => {
    const code = String(x?.code ?? x?.itemNumber ?? "").trim(),
      section = String(
        x?.section || (/^\d{1,2}\./.test(code) ? code.split(".")[0] : 1),
      ).padStart(2, "0"),
      title = x?.title ?? x?.description,
      quantity = x?.quantity,
      rate = x?.rate ?? x?.clientRate ?? null,
      unit = x?.unit;
    const errors = [];
    if (!/^\d{2}$/.test(section)) errors.push("Section");
    if (!valid(code)) errors.push("Item number");
    if (!valid(title)) errors.push("Description");
    if (!valid(unit)) errors.push("Unit");
    if (!integer(quantity, 1)) errors.push("Quantity");
    if (
      rate !== null &&
      (!integer(rate, 0, 1e10) || !Number.isSafeInteger(rate * quantity))
    )
      errors.push("Client rate");
    const work = masters.find((m) =>
      x?.workItemId
        ? m.id === x.workItemId
        : m.code === (x?.workCode || codeOf(x)),
    );
    if (x?.workItemId && !work) errors.push("Work item");
    let position = (counts.get(section) || 0) + 1;
    const ref = () =>
      wbsRefFor(p, {
        code,
        section,
        position,
        duplicate: seen.get(codeOf(x)) > 1,
      });
    let wbs = ref();
    while (wbs.word === "Check" && refs.has(wbs.code)) {
      position++;
      wbs = ref();
    }
    if (!wbs.code || refs.has(wbs.code))
      errors.push("Check: same number twice");
    if (!errors.length) {
      counts.set(section, position);
      refs.add(wbs.code);
    }
    return {
      row: n + 1,
      errors,
      section,
      sectionName: valid(x?.sectionName) ? x.sectionName : "Client BOQ",
      code,
      title,
      unit,
      rate,
      quantity,
      workItemId: work?.id || null,
      wbs_code: wbs.code,
      word: wbs.word,
    };
  });
  const ready = rows.filter((x) => !x.errors.length);
  const result = {
    rows,
    count: ready.length,
    problems: rows.length - ready.length,
    sections: new Set(ready.map((x) => x.section)).size,
    subtotal: ready.reduce(
      (n, x) => n + scale(x.quantity, x.rate || 0, 1000),
      0,
    ),
  };
  check(Number.isSafeInteger(result.subtotal));
  if (!b.commit) return { ...result, masters };
  check(!result.problems, 422, "Fix or remove problem rows");
  if (b.replace)
    for (const x of r.sections) {
      const deleted_at = instant(g.deps);
      for (const i of x.items) s.save("est_items", { deleted_at }, i);
      s.save("est_sections", { deleted_at, code: "retired-" + x.id }, x);
    }
  let pos = old.reduce((n, x) => Math.max(n, x.position || 0), 0);
  for (const x of rows) {
    if (!sections.has(x.section))
      sections.set(
        x.section,
        s.save("est_sections", {
          estimate_id: r.id,
          project_id: p,
          code: x.section,
          title: x.sectionName,
        }),
      );
    s.save("est_items", {
      project_id: p,
      section_id: sections.get(x.section),
      code: x.code,
      title: x.title,
      unit: x.unit,
      quantity_milli: x.quantity,
      client_rate_paise: x.rate,
      markup_milli: 0,
      wbs_code: x.wbs_code,
      work_item_id: x.workItemId,
      position: ++pos,
    });
  }
  return { ...saveDraft(g, r), count: rows.length };
}
export function released(g, r) {
  const rows = g.s.all(
    "SELECT * FROM est_documents WHERE company_id=? AND project_id=? AND kind='ANALYSIS' AND state='RELEASED' AND deleted_at IS NULL AND basis_day<=? ORDER BY revision DESC",
    g.s.c,
    r.project_id,
    r.basis_day,
  );
  const seen = new Set();
  return rows
    .filter((a) => !seen.has(a.source_code) && seen.add(a.source_code))
    .map((a) => {
      const x = JSON.parse(a.settings);
      return {
        id: a.id,
        title: a.title,
        code: a.source_code,
        workItem: x.workItem,
        workItemId: x.workItemId,
        revision: a.revision,
        day: a.basis_day,
        unit: x.unit || x.basis?.split(" ")[1],
        cost: scale(a.direct_paise, 1000, x.basisMilli || 1000),
        unitRate: a.unit_paise,
      };
    });
}
export function priceItems(g, r, b, preview) {
  const { s } = g,
    all = linesOf(r),
    choices = released(g, r);
  check(
    Array.isArray(b.items) &&
      b.items.length &&
      b.items.length <= 2000 &&
      new Set(b.items.map((x) => x?.id)).size === b.items.length,
  );
  const results = b.items.map((x) => {
    const i = all.find((i) => i.id === x?.id);
    check(i, 422, "Select an item in this estimate");
    if (x.code && x.code !== i.code) {
      check(
        valid(x.code) &&
          !all.some((l) => l.code.toUpperCase() === x.code.toUpperCase()),
      );
      if (!x.mode) {
        if (!preview)
          s.save("est_items", { code: x.code, wbs_code: i.wbs_code }, i);
        return { code: x.code, wbs_code: i.wbs_code };
      }
    }
    const { mode, markup = 0 } = x;
    check(integer(markup, 0, 100000));
    let cost, a, lines;
    if (mode === "ANALYSIS") {
      a = choices.find((v) => v.id === x.analysisId);
      check(
        a && a.unit === i.unit,
        422,
        "Choose a current released analysis with matching unit",
      );
      const doc = s.find("est_documents", a.id);
      const analysisLines = readLines(g, doc);
      const settings = JSON.parse(doc.settings);
      const amounts = analysisLines.map((l) => ({
        ...l,
        amount: scale(
          r.gst_treatment === "LOAD" ? (l.gross ?? l.ratePaise) : l.ratePaise,
          l.quantityMilli * (100000 + l.waste),
          100000000,
        ),
      }));
      cost = breakdown(amounts, settings).cost;
    } else if (mode === "MANUAL") {
      lines = components(g, r.project_id, {
        lines: x.lines,
        region: r.region,
        day: r.basis_day,
        gstTreatment: r.gst_treatment,
      });
      cost = breakdown(lines, {}).direct;
    } else {
      check(
        mode === "RATE" && integer(x.rate, 1, 1e12) && valid(x.note),
        422,
        "Enter a rate and note",
      );
      cost = x.rate;
    }
    const rate = scale(cost, 100000 + markup);
    check(Number.isSafeInteger(i.quantity_milli * rate) && rate > 0);
    const pricing = {
      mode,
      cost,
      lines,
      note: mode === "RATE" ? x.note : undefined,
    };
    if (!preview)
      s.save(
        "est_items",
        {
          code: x.code || i.code,
          wbs_code: i.wbs_code,
          analysis_id: a?.id || null,
          analysis_revision: a?.revision || null,
          markup_milli: markup,
          rate_paise: rate,
          pricing: JSON.stringify(pricing),
        },
        i,
      );
    return { cost, rate };
  });
  return preview ? { rows: results } : saveDraft(g, r);
}
export function grid(g, r, show) {
  const band = setting(g.s, "est.unbalanced.band")?.value;
  const sections = r.sections
    .filter((s) => s.items.length)
    .map((sec) => {
      const items = sec.items.map((i) => {
        const x = JSON.parse(i.pricing || "{}"),
          rate = i.rate_paise,
          client = i.client_rate_paise;
        const delta = rate != null && client != null ? rate - client : null;
        const percent =
          delta != null && client
            ? Math.round((delta / client) * 1000) / 10
            : null;
        const cost =
          x.cost ??
          (rate == null
            ? null
            : scale(rate, 100000, 100000 + (i.markup_milli || 0)));
        return {
          id: i.id,
          code: i.code,
          title: i.title,
          unit: i.unit,
          wbs:
            i.wbs_code ||
            wbsRefFor(r.project_id, {
              section: sec.code,
              code: i.code,
              position: sec.items.indexOf(i) + 1,
            }).code,
          quantity: i.quantity_milli,
          rate,
          client,
          position: i.position,
          amount: scale(i.quantity_milli, rate || 0, 1000),
          stale: i.stale,
          analysis: i.analysisCode,
          revision: i.analysis_revision,
          mode: i.analysis_id
            ? "ANALYSIS"
            : x.mode || (rate == null ? "" : "RATE"),
          delta,
          percent,
          word:
            delta === null
              ? ""
              : delta > 0
                ? "Above client"
                : delta < 0
                  ? "Below client"
                  : "Same",
          check: band != null && Math.abs(percent) * 1000 > band,
          ...(show
            ? {
                cost,
                markup: i.markup_milli,
                next: i.next_paise,
                lines: x.lines,
                note: x.note,
              }
            : {}),
        };
      });
      return {
        code: sec.code,
        title: sec.title,
        wbs: wbsRefFor(r.project_id, { section: sec.code }).code,
        items,
        selling: subtotal(sec.items),
        ...(show
          ? {
              cost: items.reduce(
                (n, i) => n + scale(i.quantity, i.cost || 0, 1000),
                0,
              ),
            }
          : {}),
      };
    });
  const rows = sections.flatMap((x) => x.items);
  return {
    sections,
    above: rows.filter((x) => x.delta > 0).length,
    below: rows.filter((x) => x.delta < 0).length,
    biggest: rows
      .filter((x) => x.delta)
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
      .slice(0, 5),
  };
}
