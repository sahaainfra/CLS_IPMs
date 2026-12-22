import { randomUUID } from "node:crypto";
import { workflow } from "../../platform/workflow/service.js";
import { issueNumber } from "../core/numbering/service.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { estScope, publishRate } from "./library.js";

const price = (cost, pctMilli) =>
  Math.round((cost * (100000 + pctMilli)) / 100000);
const total = (rows) => rows.reduce((n, r) => n + r.amount_paise, 0);
export function estimates(deps, actor, projectId) {
  const { s } = estScope(deps, actor, projectId, "est.estimate.create");
  const own = (table, id) => {
    const row = s.find(table, id);
    check(row?.project_id === projectId, 422, "Check the project reference");
    return row;
  };
  const plantMachine = (tag) =>
    s.one(
      "SELECT * FROM plant_machines WHERE company_id=? AND project_id=? AND site_tag=? AND deleted_at IS NULL",
      s.c,
      projectId,
      tag,
    );
  function rate(input) {
    const m = input.machine && plantMachine(input.machine);
    check(!input.machine || m, 422, "Machine unavailable");
    return publishRate(s, projectId, { ...input, machineId: m?.id });
  }
  function document({
    kind,
    title,
    reference,
    revision = 1,
    basisDay,
    region,
    due,
    settings = {},
    resources = [],
    sections = [],
    submit = false,
  }) {
    check(
      date(due) &&
        date(basisDay) &&
        valid(title) &&
        Number.isInteger(revision) &&
        revision > 0,
      422,
      "Check document",
    );
    const analysis = kind === "ANALYSIS",
      id = randomUUID();
    const lines = resources.map(
      ({ rateId, label, unit, ratePaise, quantityMilli, waste = 0 }) => {
        if (rateId) {
          const r = own("mdm_catalog", rateId);
          check(
            r.state === "APPROVED" &&
              r.page === "rates" &&
              r.effective_on <= basisDay,
            422,
            "Check resource rate",
          );
          label = r.name;
          unit = JSON.parse(r.details).unit;
          ratePaise = r.rate_paise;
        }
        check(
          valid(label) &&
            valid(unit) &&
            quantityMilli > 0 &&
            Number.isSafeInteger(quantityMilli) &&
            Number.isSafeInteger(ratePaise) &&
            ratePaise > 0 &&
            waste >= 0,
          422,
          "Check resource",
        );
        return {
          project_id: projectId,
          analysis_id: id,
          rate_id: rateId ?? null,
          label,
          unit,
          quantity_milli: quantityMilli,
          waste_pct_milli: waste,
          rate_paise: ratePaise,
          amount_paise: Math.round(
            (quantityMilli * ratePaise * (100000 + waste)) / 100000000,
          ),
        };
      },
    );
    check(!analysis || lines.length, 422, "Enter resources");
    const direct = total(lines),
      unit = price(
        direct,
        (settings.utilities || 0) +
          (settings.overhead || 0) +
          (settings.profit || 0),
      );
    const docNo = issueNumber(deps.db, {
      companyId: s.c,
      actor,
      series: analysis ? "RA" : "EST",
      projectId,
      requestKey: id,
    });
    s.save(
      "est_documents",
      {
        project_id: projectId,
        owner_id: s.me,
        doc_no: docNo,
        kind,
        title,
        revision,
        basis_day: basisDay,
        due_on: due,
        region,
        state: "DRAFT",
        source_code: reference || docNo,
        settings: JSON.stringify(settings),
        direct_paise: analysis ? direct : null,
        unit_paise: analysis ? unit : null,
      },
      null,
      id,
    );
    for (const line of lines) s.save("est_resources", line);
    const amounts = [];
    for (const section of sections) {
      const sectionId = s.save("est_sections", {
        project_id: projectId,
        estimate_id: id,
        code: section.code,
        title: section.title,
      });
      for (const item of section.items) {
        const {
          code,
          title,
          unit,
          quantityMilli,
          analysisId,
          clientRatePaise,
          markup = 0,
        } = item;
        let rate = item.ratePaise ?? null,
          revision = null;
        if (analysisId) {
          const a = own("est_documents", analysisId);
          check(
            a.kind === "ANALYSIS" && a.state === "RELEASED",
            422,
            "Choose a released analysis",
          );
          revision = item.revision ?? a.revision;
          check(
            revision >= 1 && revision <= a.revision,
            422,
            "Invalid rate revision",
          );
          if (revision === a.revision) rate = price(a.unit_paise, markup);
        }
        check(
          valid(title) &&
            valid(unit) &&
            quantityMilli > 0 &&
            Number.isSafeInteger(quantityMilli) &&
            (rate === null || (Number.isSafeInteger(rate) && rate > 0)),
          422,
          "Check item quantities and amounts",
        );
        s.save("est_items", {
          section_id: sectionId,
          project_id: projectId,
          code,
          title,
          unit,
          quantity_milli: quantityMilli,
          analysis_id: analysisId ?? null,
          analysis_revision: revision,
          rate_paise: rate,
          client_rate_paise: clientRatePaise ?? null,
          markup_milli: markup,
        });
        if (rate)
          amounts.push({
            amount_paise: Math.round((rate * quantityMilli) / 1000),
          });
      }
    }
    const selling = price(
      total(amounts),
      (settings.overhead || 0) +
        (settings.contingency || 0) +
        (settings.escalation || 0),
    );
    if (amounts.length)
      s.save(
        "est_documents",
        { selling_paise: selling },
        own("est_documents", id),
      );
    if (submit) {
      const docType = "EST_" + kind;
      s.save("est_documents", { state: "SUBMITTED" }, own("est_documents", id));
      workflow(deps).submit(
        actor,
        {
          projectId,
          docType,
          docId: id,
          docNo,
          amount: analysis ? unit : selling,
        },
        id,
      );
    }
    return own("est_documents", id);
  }
  function review(rateId, month, currentPaise, due) {
    const r = own("mdm_catalog", rateId);
    const machine = own("plant_machines", JSON.parse(r.details).machineId);
    check(
      date(month + "-01") &&
        date(due) &&
        Number.isSafeInteger(currentPaise) &&
        currentPaise > 0,
      422,
      "Check review rate",
    );
    s.save("est_rate_reviews", {
      project_id: projectId,
      rate_id: r.id,
      owner_id: s.me,
      machine_id: machine.id,
      prior_paise: r.rate_paise,
      current_paise: currentPaise,
      month,
      due_on: due,
      state: "CHECKED",
    });
  }
  return { document, review, rate };
}
export function register({ s, projects }) {
  const rows = [],
    totals = { inProgress: 0, unpriced: 0, stale: 0, waiting: 0 };
  for (const { code } of projects) {
    const list = (table) =>
      s.all(
        "SELECT * FROM " +
          table +
          " WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY id",
        s.c,
        code,
      );
    const docs = list("est_documents"),
      resources = list("est_resources"),
      sections = list("est_sections"),
      items = list("est_items");
    const stale = (item) =>
      docs.some(
        (d) =>
          d.id === item.analysis_id &&
          d.state === "RELEASED" &&
          d.revision > item.analysis_revision,
      );
    totals.inProgress += docs.filter(
      (d) => d.kind !== "ANALYSIS" && d.state !== "RELEASED",
    ).length;
    totals.unpriced += items.filter((i) => i.rate_paise == null).length;
    totals.stale += items.filter(stale).length;
    totals.waiting += docs.filter((d) => d.state === "SUBMITTED").length;
    for (const d of docs) {
      const settings = JSON.parse(d.settings);
      if (settings.supporting) continue;
      const shared = settings.parent;
      const groups = sections
        .filter((r) => r.estimate_id === (shared || d.id))
        .map((r) => ({
          ...r,
          items: items
            .filter(
              (i) => i.section_id === r.id && (!shared || i.rate_paise == null),
            )
            .sort((a, b) => a.code.localeCompare(b.code))
            .map((i) => ({ ...i, stale: stale(i) })),
        }));
      rows.push({
        ...d,
        settings,
        owner: s.person(d.owner_id).name,
        resources: resources.filter((r) => r.analysis_id === d.id),
        sections: groups,
      });
    }
    for (const r of list("est_rate_reviews"))
      rows.push({
        ...r,
        kind: "REVIEW",
        owner: s.person(r.owner_id).name,
        source_code: s.find("plant_machines", r.machine_id).site_tag,
        analyses: new Set(
          resources
            .filter((x) => x.rate_id === r.rate_id)
            .map((x) => x.analysis_id),
        ).size,
      });
  }
  return { projects, rows, totals };
}
