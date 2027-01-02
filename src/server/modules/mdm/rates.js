import { breakdown } from "../est/analysis.js";
import { scope } from "./access.js";
import { libraryEnabled } from "../est/library.js";
import { records } from "../est/service.js";
import { linesOf } from "../est/provision.js";
import { isEnabled } from "../core/flags.js";
import { store, today } from "../updates/store.js";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";

export const rateGate = (d, c) =>
  libraryEnabled(d, c) &&
  isEnabled(d.db, "ff.mdm.p0606", d.config.mode, c) &&
  isEnabled(d.db, "ff.mdm.p0603", d.config.mode, c);
export function rateScope(deps, actor, q, single = false) {
  const p = q?.projectId || "all";
  const { projects } = scope(deps, actor, "rates", p);
  check(rateGate(deps, actor.companyId), 404, "Rate pages unavailable");
  check(!single || p !== "all", 422, "Select a project");
  return { deps, actor, projects, s: store(deps, actor) };
}
const words = {
  DRAFT: "Draft",
  SUBMITTED: "In approval",
  RELEASED: "Released",
  SUPERSEDED: "Superseded",
  RETURNED: "Returned",
  WITHDRAWN: "Withdrawn",
  REJECTED: "Rejected",
};
const groups = ["Materials", "Labour", "Machinery", "Plant concrete"];
function groupOf(line, rate) {
  if (line.resource_type)
    return (
      { MATERIAL: 0, LABOUR: 1, EQUIPMENT: 2, PLANT_CONCRETE: 3 }[
        line.resource_type
      ] ?? 4
    );
  const kind = rate && JSON.parse(rate.details).sourceKind;
  return (
    { WAGE: 1, LABOUR: 1, MACHINERY: 2, MACHINE: 2, PLANT: 3 }[kind] ??
    (rate ? 0 : line.unit === "day" ? 2 : 0)
  );
}
function library(g, day) {
  const all = g.projects.flatMap((p) =>
    g.s.all(
      "SELECT id,project_id,code,name,details,rate_paise,effective_on,state FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='rates' AND deleted_at IS NULL ORDER BY effective_on,updated_at,id",
      g.s.c,
      p.code,
    ),
  );
  const latest = new Map(),
    byId = new Map();
  for (const r of all) {
    byId.set(r.id, r);
    if (r.state === "APPROVED" && r.effective_on <= day)
      latest.set(r.project_id + "/" + r.code, r);
  }
  return { latest, byId };
}
const releasedKey = (r) => r.project_id + "/" + r.source_code;
const match = (f, word) =>
  !f ||
  f === "All" ||
  f === word ||
  f === word.toUpperCase().replaceAll(" ", "_");
export function rateAnalyses(deps, a, q, id) {
  const g = rateScope(deps, a, q);
  const day = today(deps);
  const { latest, byId } = library(g, day);
  const first = q.first === "1" && !id;
  const docs = records(g, true).rows.filter((r) => r.kind === "ANALYSIS");
  const choices = ["Standard library", "Project", "Variation"];
  const statuses = [...Object.values(words), "Out of date"];
  check(
    choices.some((v) => match(q.scope, v)) &&
      statuses.some((v) => match(q.status, v) || q.status === "SUBMITTED"),
    422,
    "Invalid scope or status",
  );
  const released = new Map();
  for (const r of docs)
    if (r.state === "RELEASED")
      released.set(
        releasedKey(r),
        Math.max(r.revision, released.get(releasedKey(r)) || 0),
      );
  const used = new Set();
  const all = docs
    .map((r) => {
      const detail = can(a, "est.estimate.cost", { projectId: r.project_id });
      const newerVersionReleased =
        (released.get(releasedKey(r)) || 0) > r.revision;
      const status = newerVersionReleased ? "Superseded" : words[r.state];
      const amounts = [0, 0, 0, 0];
      let outOfDate = newerVersionReleased;
      const resources = r.resources.map((l) => {
        const rate = byId.get(l.rate_id);
        const current = rate && latest.get(r.project_id + "/" + rate.code);
        if (current) {
          used.add(current.id);
          if (
            current.effective_on > rate.effective_on ||
            current.rate_paise !== l.rate_paise
          )
            outOfDate = true;
        }
        const group = groupOf(l, rate);
        amounts[group] ??= 0;
        amounts[group] += l.amount_paise;
        return {
          label: l.label,
          unit: l.unit,
          quantityMilli: l.quantity_milli,
          group: groups[group] || "Other",
          ...(detail ? { amountPaise: l.amount_paise } : {}),
        };
      });
      const settings = r.settings;
      return {
        id: r.id,
        code: r.source_code,
        title: r.title,
        version: r.revision,
        project: r.project_id,
        region: r.region,
        workItem: settings.workItem || r.title,
        basis: settings.basis || "1 " + (resources[0]?.unit || "unit"),
        scope: settings.scope || "Project",
        status,
        effectiveDate: r.basis_day,
        unitRatePaise: r.unit_paise,
        newerVersionReleased,
        outOfDate,
        owner: r.owner,
        approval: !!r.approval,
        protocol: r.protocol,
        due: r.due_on,
        ...(detail
          ? {
              directPaise: r.direct_paise,
              addOnsPaise: r.unit_paise - r.direct_paise,
              shares: groups.map((label, i) => ({
                label,
                percent: r.direct_paise
                  ? Math.round((amounts[i] * 1000) / r.direct_paise) / 10
                  : 0,
              })),
            }
          : {}),
        ...(id || first ? { resources } : {}),
      };
    })
    .sort(
      (a, b) =>
        Number(b.scope === "Project") - Number(a.scope === "Project") ||
        a.code.localeCompare(b.code) ||
        b.version - a.version,
    );
  if (first) return { record: all[0] ?? null };
  if (id) {
    const record = all.find((r) => r.id === id);
    check(record, 404, "Analysis unavailable");
    return { record };
  }
  const rows = all.filter((r) => match(q.scope, r.scope));
  const accepts = (f, r) =>
    match(f, r.status) ||
    (match(f, "Out of date") && r.outOfDate) ||
    (f === "SUBMITTED" && r.status === "In approval");
  return {
    day,
    projects: g.projects,
    createProjects: g.projects.filter(({ code: projectId }) =>
      ["est.estimate.cost", "mdm.analyse.edit"].every((key) =>
        can(a, key, { projectId }),
      ),
    ),
    scopes: choices,
    counts: Object.fromEntries(
      ["All", "Draft", "In approval", "Released", "Out of date"].map((f) => [
        f,
        rows.filter((r) => accepts(f, r)).length,
      ]),
    ),
    rows: rows.filter((r) => accepts(q.status, r)),
    items: [...latest.values()]
      .filter((r) => used.has(r.id))
      .map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        project: r.project_id,
        unit: JSON.parse(r.details).unit,
        ratePaise: r.rate_paise,
      })),
  };
}
const money = (n) => {
  check(Number.isSafeInteger(n), 422, "Rate exceeds calculation range");
  return n;
};
// Round only at the resource, rate and extended amount boundaries.
// Intermediate products may exceed Number.MAX_SAFE_INTEGER on large BOQs.
function scaled(numerator, denominator) {
  const sign = numerator < 0n ? -1n : 1n;
  return money(
    Number(sign * ((numerator * sign + denominator / 2n) / denominator)),
  );
}
const withPercent = (base, milli) =>
  scaled(BigInt(money(base)) * BigInt(100000 + milli), 100000n);
// What an analysis comes to when some of its lines have another rate: its unit rate, and
// the direct cost of a unit before and after. `settings` are those of the analysis.
export function repriced(doc, lines, rateOf) {
  let direct = doc.direct_paise;
  for (const l of lines)
    direct +=
      scaled(
        BigInt(l.quantity_milli) *
          BigInt(rateOf(l)) *
          BigInt(100000 + l.waste_pct_milli),
        100000000n,
      ) - l.amount_paise;
  const calculate = (amount) => breakdown([{ amount }], doc.settings),
    after = calculate(direct);
  return {
    unit: after.unit,
    before: calculate(doc.direct_paise).cost,
    after: after.cost,
  };
}
// What an item of an estimate moves by, with its own markup on the direct cost.
export const extendedChange = (line, { before, after }) => {
  const extended = (unit) =>
    scaled(
      BigInt(line.quantity_milli) *
        BigInt(withPercent(unit, line.markup_milli || 0)),
      1000n,
    );
  return extended(after) - extended(before);
};
export function impact(deps, a, b) {
  const g = rateScope(deps, a, b, true);
  const p = g.projects[0].code;
  const next =
    b.newRatePaise ??
    (/^\d+(\.\d{1,2})?$/.test(String(b.newRate))
      ? Math.round(Number(b.newRate) * 100)
      : null);
  check(
    valid(b.item) &&
      date(b.date) &&
      Number.isSafeInteger(next) &&
      next > 0 &&
      next <= 100000000,
    422,
    "Check the item, rate and date",
  );
  const { byId, latest } = library(g, b.date);
  const code = byId.get(b.item)?.code ?? b.item;
  const selected = latest.get(p + "/" + code);
  check(selected, 422, "Item unavailable on that date");
  const docs = records(g, true).rows;
  const permitted =
    can(a, "est.estimate.view", { projectId: p }) &&
    can(a, "est.estimate.cost", { projectId: p });
  const estimates = permitted
    ? docs.filter(
        (r) =>
          r.kind === "ESTIMATE" &&
          ["SUBMITTED", "RETURNED", "DRAFT"].includes(r.state),
      )
    : [];
  const changes = new Map(),
    rows = [];
  for (const doc of docs) {
    if (doc.kind !== "ANALYSIS") continue;
    const matches = doc.resources.filter(
      (l) => byId.get(l.rate_id)?.code === code,
    );
    if (!matches.length) continue;
    const moved = repriced(doc, matches, () => next),
      newUnitPaise = moved.unit,
      oldUnitPaise = doc.unit_paise,
      differencePaise = newUnitPaise - oldUnitPaise;
    // A BOQ applies its own markup to direct cost per unit.
    changes.set(doc.id, moved);
    rows.push({
      id: doc.id,
      code: doc.source_code,
      title: doc.title,
      version: doc.revision,
      oldUnitPaise,
      newUnitPaise,
      differencePaise,
      percent: oldUnitPaise
        ? Math.round((differencePaise * 10000) / oldUnitPaise) / 100
        : null,
      direction:
        differencePaise > 0 ? "Up" : differencePaise < 0 ? "Down" : "Unchanged",
    });
  }
  rows.sort((a, b) => a.code.localeCompare(b.code) || b.version - a.version);
  if (!permitted) return { rows };
  const affected = [];
  for (const e of estimates) {
    let delta = 0,
      count = 0;
    for (const line of linesOf(e)) {
      const change = changes.get(line.analysis_id);
      if (!change) continue;
      count++;
      // Only the selected input changes. Keep any pre-existing revision gap separate.
      delta += extendedChange(line, change);
    }
    if (count)
      affected.push({
        id: e.id,
        code: e.source_code,
        title: e.title,
        count,
        differencePaise: delta,
      });
  }
  return {
    rows,
    estimates: affected.sort((a, b) => a.code.localeCompare(b.code)),
    totalChangePaise: money(
      affected.reduce((n, e) => n + e.differencePaise, 0),
    ),
  };
}
