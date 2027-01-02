// Who hears of a guarantee that ends or needs a step: Accounts, the CFO and the person who
// runs the project, in My work, 90, 60, 30 and 7 days before its end and when it has ended.
// The review runs once a day; what is settled leaves the list by itself.
import { actionWords, guaranteesCreate, guaranteesFlag, guaranteesPath, guaranteesView, kinds } from "../../../../shared/finGuarantees.js";
import { homeView } from "../../../../shared/bill.js";
import { guaranteesPath as clientPath } from "../../../../shared/billGuarantees.js";
import { can } from "../../../platform/authz/index.js";
import { isEnabled } from "../../core/flags.js";
import { registerMyDaySection } from "../../ui/myDaySections.js";
import { atomic, offset, store, today } from "../../updates/store.js";
import { companyScope, markFor, registerRows } from "./register.js";
const prefix = "fin-guarantee-";
// One row for a guarantee, its last day and a mark, so that a guarantee that was extended is
// told again. The mark of a step is its word.
const markOfRow = (x) => {
  if (x.end || x.paying) return null;
  const mark = markFor(x);
  return mark !== null ? "d" + mark : actionWords.includes(x.word) ? x.word.toLowerCase() : null;
};
const needs = {
  CLAIM: "Claim lodged",
  EXPIRED: "Guarantee has ended",
  EXTENSION: "Guarantee to extend",
  SHORT: "Guarantee is too small",
  NO_DATE: "Guarantee without its last day",
  TO_RETURN: "To be returned",
};
const needOf = (x) => {
  const mark = markFor(x);
  return {
    title: x.number + " · " + (needs[x.word] ?? "Guarantee ends"),
    detail: [kinds[x.kind], x.party].filter(Boolean).join(" · "),
    due: mark === null ? null : x.validTo,
    since: mark === null ? null : offset(x.validTo, -mark),
  };
};
const link = (x) => guaranteesPath + "?" + new URLSearchParams({ id: x.id });
export function reviewGuarantees(deps, companyId) {
  const g = companyScope(deps, companyId),
    { s, day } = g,
    wanted = new Set(),
    tell = (role, x, path, right) => {
      const who = s.role(role, x.projectId) ?? (role === "ACC" ? s.role("ACCMGR", x.projectId) : null);
      if (!who || !can(s.person(who.id), right, { projectId: x.projectId })) return;
      const id = prefix + role.toLowerCase() + "-" + x.id + "-" + (x.validTo ?? "0") + "-" + markOfRow(x),
        need = needOf(x);
      wanted.add(id);
      s.assign(id, who.id, x.projectId, "fin", need.title, need.detail, need.due ?? day, path, right);
    };
  return atomic(deps.db, () => {
    for (const x of registerRows(g)) {
      if (!markOfRow(x)) continue;
      tell("ACC", x, link(x), guaranteesView);
      tell("CFO", x, link(x), guaranteesView);
      // The Project Manager owns the contract, and opens the page of Client billing.
      if (x.source === "PROJ") tell("PM", x, clientPath + "?" + new URLSearchParams({ project: x.projectId, id: x.sourceId }), homeView);
    }
    for (const { id } of s.all("SELECT id FROM ui_work_items WHERE company_id=? AND id LIKE ? AND completed_at IS NULL AND deleted_at IS NULL", companyId, prefix + "%")) if (!wanted.has(id)) s.finish(id);
    return wanted.size;
  });
}
const lastRun = new WeakMap();
export function scheduledGuarantees(deps) {
  const day = today(deps);
  if (lastRun.get(deps.db) === day) return;
  for (const { id } of deps.db.prepare("SELECT id FROM core_companies WHERE deleted_at IS NULL").all())
    if (isEnabled(deps.db, guaranteesFlag, deps.config.mode, id)) reviewGuarantees(deps, id);
  lastRun.set(deps.db, day);
}
// The card of the morning in My day.
registerMyDaySection("fin-guarantees", (deps, a, projectId, day) => {
  if (!isEnabled(deps.db, guaranteesFlag, deps.config.mode, a.companyId) || !can(a, guaranteesView, { projectId }) || !(can(a, guaranteesCreate, { projectId }) || a.roles.some((r) => r.code === "CFO"))) return null;
  const s = store(deps, a),
    projects = s.all("SELECT * FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL", s.c, projectId),
    rows = registerRows({ deps, actor: a, s, projects, day: day ?? today(deps) }).filter(markOfRow);
  return {
    permission: guaranteesView,
    title: "Guarantees to look after",
    count: rows.length,
    link: guaranteesPath + "?" + new URLSearchParams({ project: projectId, q: "ACTION" }),
    rows: rows.slice(0, 20).map((x) => ({ id: "guarantee:" + x.id, title: needOf(x).title, detail: needOf(x).detail, project: projectId, link: link(x) })),
  };
});
