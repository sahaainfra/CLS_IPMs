import {
  assetMonth,
  assetsConfirm,
  assetsFlag,
  assetsPath,
  assetsView,
} from "../../../../shared/finAssets.js";
import { monthDays } from "../../../../shared/finCentres.js";
import { can } from "../../../platform/authz/index.js";
import { isEnabled } from "../../core/flags.js";
import { check } from "../../eng/validators.js";
import { date } from "../../hr/validators.js";
import { atomic, store, today } from "../../updates/store.js";
import { finScope } from "../access.js";
import { closedPeriod, writeJournal } from "../journals.js";
import { wearDue } from "./book.js";
import { wearLines } from "./entry.js";
import { mine, saveWear } from "./papers.js";
// The depreciation of a month of the company. It is worked out again each time it
// is asked for, and stands in the books when the Accounts Manager or the CFO
// confirms the sum that they saw: one entry for each project, on the last day.
const months = "fin_asset_months";
const inUse = (s) =>
  s.all(
    "SELECT * FROM fin_assets WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY number",
    s.c,
  );
const ended = (day) =>
  monthDays(day.slice(0, 7))[1] === day
    ? day.slice(0, 7)
    : new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 2, 1))
        .toISOString()
        .slice(0, 7);
export const newestMonth = (deps) => ended(today(deps));
export const confirmed = (s, month) =>
  s.one(
    `SELECT m.*,u.name who FROM ${months} m JOIN iam_users u ON u.id=m.confirmed_by WHERE m.company_id=? AND m.month=? AND m.deleted_at IS NULL`,
    s.c,
    month,
  );
const lastConfirmed = (s) =>
  s.one(
    `SELECT max(month) month FROM ${months} WHERE company_id=? AND deleted_at IS NULL`,
    s.c,
  ).month;
/** What a month brings, asset by asset, before it is confirmed. */
export function dueOf(s, month) {
  const end = monthDays(month)[1];
  return inUse(s).flatMap((asset) =>
    wearDue(s, asset, end).map((x) => ({
      ...x,
      assetId: asset.id,
      reference: asset.number,
      name: asset.name,
      classCode: asset.class_code,
    })),
  );
}
const monthIn = (v, newest) => {
  check(typeof v === "string" && date(v + "-01"), 422, "Choose the month");
  check(v <= newest, 422, "The month is not over yet");
  return v;
};
/** GET /fin/assets/depreciation */
export function monthPage(deps, a, q = {}) {
  const s = finScope(deps, a, assetsView, assetsFlag),
    projects = mine(s, a, assetsView),
    seen = new Set(projects.map((p) => p.code)),
    newest = newestMonth(deps),
    month = monthIn(q.month ?? newest, newest),
    run = confirmed(s, month),
    last = lastConfirmed(s),
    asked = q.projectId && q.projectId !== "all" ? String(q.projectId) : null;
  check(!asked || seen.has(asked), 403, "Project access denied");
  const all = run
      ? s
          .all(
            `SELECT w.*,a.number,a.name,a.class_code,j.number journal FROM fin_asset_wear w JOIN fin_assets a ON a.id=w.asset_id LEFT JOIN fin_journals j ON j.id=w.journal_id
             WHERE w.company_id=? AND w.month_id=? AND w.deleted_at IS NULL ORDER BY a.number,w.from_on`,
            s.c,
            run.id,
          )
          .map((w) => ({
            assetId: w.asset_id,
            reference: w.number,
            name: w.name,
            classCode: w.class_code,
            project: w.project_id,
            from: w.from_on,
            through: w.through_on,
            days: w.days,
            shifts: w.second_shifts,
            extraPaise: w.extra_paise,
            paise: w.amount_paise,
            journal: w.journal,
          }))
      : last && month <= last
        ? []
        : dueOf(s, month).map(({ account, wearAccount, machine, ...x }) => x),
    rows = all.filter((x) => seen.has(x.project) && (!asked || x.project === asked)),
    whole = mine(s, a, assetsConfirm).length === projectCount(s);
  return {
    month,
    newest,
    run: run && { by: run.who, on: run.confirmed_on, openRates: !!run.open_rates },
    rows,
    totalPaise: rows.reduce((n, x) => n + x.paise, 0),
    openRates: run
      ? !!run.open_rates
      : rows.some((x) => x.confirmed === false),
    projects: projects.map((p) => ({
      ...p,
      paise: rows.reduce((n, x) => n + (x.project === p.code ? x.paise : 0), 0),
    })),
    // The month is one for the company, so the person sees all of it.
    canConfirm: !run && !asked && whole && rows.length > 0 && !(last && month <= last),
    // A person who looks at one project is led to all of them.
    confirmsInAll: !run && !!asked && whole && all.length > 0 && !(last && month <= last),
  };
}
const projectCount = (s) =>
  s.one(
    "SELECT count(*) n FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
    s.c,
  ).n;
/** POST /fin/assets/depreciation: `totalPaise` is the sum that the person saw. */
export function confirmMonth(deps, a, b = {}) {
  const s = finScope(deps, a, assetsConfirm, assetsFlag);
  check(
    mine(s, a, assetsConfirm).length === projectCount(s),
    403,
    "Project access denied",
  );
  return atomic(deps.db, () => {
    const month = monthIn(b.month, newestMonth(deps)),
      end = monthDays(month)[1],
      last = lastConfirmed(s);
    check(
      !last || month > last,
      409,
      "The depreciation of " + last + " is confirmed already",
    );
    const waits = s.one(
      "SELECT p.number FROM fin_asset_papers p WHERE p.company_id=? AND p.kind IN ('OUT','MOVE') AND p.state IN ('SUBMITTED','RETURNED') AND p.day<=? AND p.deleted_at IS NULL ORDER BY p.number LIMIT 1",
      s.c,
      end,
    );
    check(!waits, 409, "Decide the paper " + waits?.number + " first");
    const parts = dueOf(s, month),
      total = parts.reduce((n, x) => n + x.paise, 0),
      open = parts.some((x) => !x.confirmed);
    check(parts.length, 409, "No asset has a depreciation in this month");
    check(
      b.totalPaise === total,
      409,
      "The figures changed. Look at them again",
    );
    check(
      !open || b.openRates === true,
      422,
      "Some rates wait for the accountant. Say that you saw it",
    );
    const id = s.save(months, {
      month,
      amount_paise: total,
      open_rates: open ? 1 : 0,
      confirmed_by: a.userId,
      confirmed_on: today(deps),
    });
    for (const [project, list] of Map.groupBy(parts, (x) => x.project)) {
      const some = list.filter((x) => x.paise),
        made = some.length
          ? writeJournal(s, {
              projectId: project,
              voucherType: "DEP",
              kind: "POSTING",
              postingDate: end,
              module: "fin",
              sourceType: assetMonth,
              sourceId: id,
              sourceNo: "DEP " + month,
              sourceKey: [assetMonth, id, project].join(":"),
              narration: ["DEP " + month, "Depreciation of the month", project, list.length + " assets"].join(" · "),
              lines: wearLines(s, end, some),
            }).id
          : null;
      for (const x of list)
        saveWear(s, x.assetId, x, { month_id: id, journal_id: made });
    }
    s.finish("asset-month-" + month);
    return monthPage(deps, a, { month });
  });
}
/** The day before a month of the register that is not in the books yet. The month
 * close of Accounts (ERP-185) asks here. */
export const monthOpen = (s, month) =>
  !confirmed(s, month) && !(lastConfirmed(s) >= month) && dueOf(s, month).length > 0;
/** On the last day of a month the Accounts Manager hears of it, once. */
export function scheduledAssets(deps) {
  let told = 0;
  for (const { id } of deps.db
    .prepare(
      "SELECT id FROM core_companies c WHERE EXISTS(SELECT 1 FROM fin_assets a WHERE a.company_id=c.id AND a.state='ACTIVE')",
    )
    .all()) {
    if (!isEnabled(deps.db, assetsFlag, deps.config.mode, id)) continue;
    const s = store(deps, { companyId: id, userId: "system" }),
      month = newestMonth(deps),
      key = "asset-month-" + month;
    if (s.find("ui_work_items", key) || confirmed(s, month)) continue;
    const [first] = inUse(s),
      who = s.role("ACCMGR", first.project_id);
    if (
      !who ||
      !can(s.person(who.id), assetsConfirm, { projectId: first.project_id }) ||
      closedPeriod(s, first.project_id, monthDays(month)[1]) ||
      !monthOpen(s, month)
    )
      continue;
    atomic(deps.db, () =>
      s.assign(
        key,
        who.id,
        first.project_id,
        "fin",
        "Depreciation of the month to confirm",
        month,
        today(deps),
        assetsPath + "?" + new URLSearchParams({ q: "month" }),
        assetsView,
      ),
    );
    told++;
  }
  return told;
}
