import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { offset, today } from "../updates/store.js";
import { taxBook } from "../mdm/tax.js";
import { projectRates, rateSettings } from "../plant/rates.js";
import { publishRate } from "./library.js";
import { splitGst } from "../../../shared/gst.js";
import { sourceOf } from "../../../client/platform/rates/rateSources.js";

export function workItems(s, p) {
  return s
    .all(
      `SELECT i.id,i.code,i.name,c.details FROM mdm_items i
 JOIN mdm_item_specs z ON z.item_id=i.id AND z.company_id=i.company_id AND z.deleted_at IS NULL
 JOIN mdm_changes c ON c.id=z.id AND c.company_id=i.company_id
 WHERE i.company_id=? AND i.project_id=? AND i.in_use=1 AND i.deleted_at IS NULL ORDER BY i.code`,
      s.c,
      p,
    )
    .filter((r) =>
      ["Work item", "Composite"].includes(JSON.parse(r.details).itemType),
    )
    .map(({ id, code, name }) => ({ id, code, name }));
}
export const levels = ["PROJECT", "CITY", "STATE", "CENTRAL"];
export function lookup(rows, q) {
  const item = rows.find((r) => r.id === q.itemId || r.itemId === q.itemId);
  const code = item?.code || q.itemId;
  const state = q.stateCode || q.region;
  return rows
    .filter(
      (r) =>
        r.code === code &&
        r.effective <= q.date &&
        (r.level === "PROJECT"
          ? r.projectId === q.projectId
          : r.level === "CENTRAL" ||
            (!!state &&
              r.stateCode === state &&
              (r.level === "STATE" ||
                (!!q.cityCode && r.cityCode === q.cityCode)))),
    )
    .sort(
      (a, b) =>
        levels.indexOf(a.level) - levels.indexOf(b.level) ||
        b.effective.localeCompare(a.effective),
    )[0];
}
export function catalogue(g, p, day) {
  check(date(day), 422, "Choose a date");
  const { s } = g,
    taxes = taxBook(s, p, day).current;
  return s
    .all(
      `SELECT c.id,c.code,c.name,c.project_id,c.details,c.effective_on,c.rate_paise,e.source_kind,e.level,e.state_code,e.city_code,i.id AS item,i.hsn,i.gst_code
 FROM mdm_catalog c LEFT JOIN est_rate_sources e ON e.rate_id=c.id AND e.company_id=c.company_id AND e.deleted_at IS NULL
 LEFT JOIN mdm_items i ON i.company_id=c.company_id AND i.code=c.code AND i.project_id=c.project_id AND i.deleted_at IS NULL
 WHERE c.company_id=? AND c.page='rates' AND c.state='APPROVED' AND c.deleted_at IS NULL AND c.effective_on<=? AND (c.project_id=? OR e.level IN ('CITY','STATE','CENTRAL')) ORDER BY c.effective_on DESC,c.updated_at DESC,c.id`,
      s.c,
      day,
      p,
    )
    .map((x) => {
      const d = JSON.parse(x.details),
        tax = taxes.get(x.gst_code || d.gstCode);
      const r = {
        ...d,
        id: x.id,
        code: x.code,
        name: x.name,
        projectId: x.project_id,
        effective: x.effective_on,
        ratePaise: x.rate_paise,
        itemId: x.item || d.itemId || x.code,
        level: x.level || "PROJECT",
        stateCode: x.state_code || d.region,
        cityCode: x.city_code,
        hsn: x.hsn || d.hsn,
        sourceKind: x.source_kind || d.sourceKind,
      };
      const src = sourceOf(r, day);
      r.type =
        d.resourceType ||
        { machine: "EQUIPMENT", plant: "PLANT_CONCRETE", labour: "LABOUR" }[
          src.kind
        ] ||
        "MATERIAL";
      r.tab =
        { EQUIPMENT: "machines", PLANT_CONCRETE: "plant", LABOUR: "labour" }[
          r.type
        ] || "materials";
      if (r.type === "MATERIAL" && tax && !tax.closed) {
        r.gst = Number(tax.rate);
        r.local = splitGst(r.ratePaise, r.gst, true);
        r.interstate = splitGst(r.ratePaise, r.gst, false);
        r.gross = r.local.total;
      }
      return { ...r, ageDays: src.ageDays };
    })
    .filter((r) => r.ratePaise > 0 && r.unit);
}
export function sources(g, q) {
  const day = q.date || today(g.deps),
    { s, actor } = g;
  check(date(day));
  const month = offset(day.slice(0, 7) + "-01", -1).slice(0, 7);
  const rows = g.projects.flatMap(({ code: p }) => {
    const ok = (k) => can(actor, k, { projectId: p });
    const data = catalogue(g, p, day).filter(
      (r) => r.projectId === p && (!q.plantId || q.plantId === r.plantId),
    );
    const machines = s.one(
      "SELECT id FROM plant_rate_settings WHERE company_id=? AND deleted_at IS NULL",
      s.c,
    )
      ? projectRates(s, p, {
          ...rateSettings(s),
          month,
          months: [month],
          asOf: day,
          current: day.slice(0, 7),
          basis: "HOUR",
          withDiesel: false,
        })
      : [];
    const costs = s.all(
      "SELECT id,plant_id,month,snapshot FROM rmc_cost_periods WHERE company_id=? AND project_id=? AND state='CLOSED' AND month<=? AND deleted_at IS NULL ORDER BY month DESC",
      s.c,
      p,
      month,
    );
    const wages = ok("hr.worker.view")
      ? s.all(
          "SELECT r.* FROM hr_wages r JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type='HR_WAGE' AND w.doc_id=r.id AND w.status='APPROVED' AND w.deleted_at IS NULL WHERE r.company_id=? AND r.project_id=? AND r.effective_on<=? AND r.contractor IS NULL AND r.deleted_at IS NULL ORDER BY r.effective_on DESC",
          s.c,
          p,
          day,
        )
      : [];
    const master = s.all(
      `SELECT i.code,i.name,i.id,c.details FROM mdm_items i LEFT JOIN mdm_item_specs z ON i.id=z.item_id AND i.company_id=z.company_id AND z.deleted_at IS NULL LEFT JOIN mdm_changes c ON c.id=z.id AND c.company_id=i.company_id WHERE i.company_id=? AND i.project_id=? AND i.deleted_at IS NULL AND i.in_use=1`,
      s.c,
      p,
    );
    for (const c of costs) {
      const { plant, rows } = JSON.parse(c.snapshot);
      for (const row of rows) {
        if (
          row.provisional ||
          row.ratePaise <= 0 ||
          data.some((r) => r.plantId === c.plant_id && r.grade === row.grade)
        )
          continue;
        const code = plant.code + "-" + row.grade;
        const item = master.find((x) => x.code === code);
        data.push({
          id: c.id + "-" + row.grade,
          projectId: p,
          plantId: c.plant_id,
          code,
          name:
            item?.name || "No item for " + row.grade + " from " + plant.code,
          missingItem: !item,
          grade: row.grade,
          unit: "m³",
          region: plant.region || p,
          source: "Plant cost",
          sourceKind: "PLANT",
          tab: "plant",
          type: "PLANT_CONCRETE",
          level: "PROJECT",
          unpublished: true,
        });
      }
    }
    for (const w of wages) {
      const item = master.find(
        (x) =>
          x.details &&
          JSON.parse(x.details).itemType === "Labour" &&
          x.name.toLowerCase() === w.trade.toLowerCase(),
      );
      if (item && !data.some((r) => r.code === item.code)) {
        const region = s.one(
          "SELECT region FROM est_documents WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY basis_day DESC LIMIT 1",
          s.c,
          p,
        )?.region;
        if (region)
          data.push({
            id: w.id,
            projectId: p,
            code: item.code,
            name: item.name,
            unit: "day",
            region,
            source: "Wage rate",
            sourceKind: "WAGE",
            tab: "labour",
            type: "LABOUR",
            level: "STATE",
            unpublished: true,
          });
      }
    }
    const seen = new Set();
    return data
      .filter((r) => !seen.has(r.code) && seen.add(r.code))
      .map((r) => {
        const show = ok("est.estimate.cost");
        const b = {
          id: r.id,
          projectId: p,
          code: r.code,
          name: r.name,
          unit: r.unit,
          source: r.source,
          sourceKind: r.sourceKind,
          tab: r.tab,
          level: r.level,
          ageDays: r.ageDays,
          effective: r.effective,
          region: r.region,
          month: r.month,
          hr: ok("hr.worker.view"),
        };
        if (!show) return b;
        const extra = {};
        if (r.tab === "machines") {
          const m = machines.find((v) => v.machineId === r.machineId);
          const review = s.one(
            "SELECT * FROM est_rate_reviews WHERE company_id=? AND project_id=? AND rate_id=? AND month<=? AND deleted_at IS NULL ORDER BY month DESC",
            s.c,
            p,
            r.id,
            month,
          );
          if (m && !m.missingSplit)
            Object.assign(extra, {
              current:
                r.unit.toUpperCase() === "DAY"
                  ? m.dayPaise
                  : r.withDiesel
                    ? m.allInPaise
                    : m.ratePaise,
              currentMonth: month,
              sourceIds: m.sourceIds,
            });
          else if (review)
            Object.assign(extra, {
              current: review.current_paise,
              currentMonth: review.month,
              sourceIds: [review.id],
            });
        } else if (r.tab === "plant") {
          for (const c of costs.filter((c) => c.plant_id === r.plantId)) {
            const v = JSON.parse(c.snapshot).rows.find(
              (v) => v.grade === r.grade,
            );
            if (v) {
              Object.assign(extra, {
                current: v.ratePaise,
                currentMonth: c.month,
                perM3: v.perM3,
                sourceIds: [c.id],
              });
              break;
            }
          }
        } else if (r.tab === "labour") {
          const w = wages.find((w) =>
            r.name.toLowerCase().split(" / ").includes(w.trade.toLowerCase()),
          );
          if (w)
            Object.assign(extra, {
              current: w.daily_paise,
              minimum: w.minimum_paise,
              wageDate: w.effective_on,
              currentMonth: w.effective_on.slice(0, 7),
              skill: w.skill,
              sourceIds: [w.id],
            });
        }
        const diff =
          extra.current && r.ratePaise ? extra.current - r.ratePaise : 0;
        const analyses = s.one(
          "SELECT count(DISTINCT analysis_id) n FROM est_resources WHERE company_id=? AND project_id=? AND rate_id=? AND deleted_at IS NULL",
          s.c,
          p,
          r.id,
        ).n;
        return {
          ...r,
          ...b,
          ...extra,
          analyses,
          diff,
          changed: Math.abs(diff) * 100 > 2 * r.ratePaise,
          canEdit: ok("mdm.rate.edit") && !r.missingItem && !!extra.current,
        };
      });
  });
  return {
    rows,
    projects: s
      .all(
        "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
        s.c,
      )
      .filter((x) => can(actor, "mdm.analyse.view", { projectId: x.code })),
    day,
  };
}
export function syncRate(g, id, b) {
  const r = sources(g, { date: b.date }).rows.find((x) => x.id === id);
  check(r && r.canEdit, 422, "No available source");
  const wage = r.tab === "labour",
    minimum = b.kind === "minimum";
  const source = wage
    ? "Wage rate " +
      (minimum ? "minimum" : "contract") +
      " " +
      r.region +
      " " +
      r.wageDate
    : r.tab === "plant"
      ? "Plant cost period " + r.currentMonth + " " + r.code
      : "Machine rate " + r.currentMonth + " " + r.code;
  check(valid(source) && source.length <= 120);
  return {
    id: publishRate(g.s, b.projectId, {
      ...r,
      source,
      month: r.currentMonth,
      ratePaise: wage && minimum ? r.minimum : r.current,
      level: wage ? "STATE" : "PROJECT",
      sourceKind: r.tab === "machines" ? "MACHINERY" : r.sourceKind,
      replaceId: id,
    }),
  };
}
