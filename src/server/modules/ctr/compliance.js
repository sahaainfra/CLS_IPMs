// The proofs of one month: PF, ESI, wages, bank, licence, insurance and BOCW.
// One person enters them and a second person verifies them.
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { instant, offset, store } from "../updates/store.js";
import {
  complianceItems as kinds,
  compliancePath,
  itemStates,
  labourView as view,
  skills,
} from "../../../shared/labour.js";
import {
  actsAs,
  dueOn,
  firmHere,
  labourScope,
  month,
  switchedOn,
} from "./labour.js";
const table = "ctr_compliance",
  keys = Object.keys(kinds);
export const lastDay = (p) => {
  const [y, m] = p.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
export const isMonth = (p) => /^\d{4}-(0[1-9]|1[0-2])$/.test(p ?? "");
export const monthBefore = (p) => month(offset(p + "-01", -1));
export const complianceRow = (g, firmId, p) =>
  g.s.one(
    "SELECT * FROM ctr_compliance WHERE company_id=? AND project_id=? AND subcontractor_id=? AND period=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    firmId,
    p,
  );
// What the register says on the last day of the month.
function registered(firm, key, p) {
  const [reference, to] = {
    LICENCE: [firm.labour_licence_no, firm.labour_licence_to],
    INSURANCE: [firm.compensation_policy_no, firm.compensation_policy_to],
    BOCW: [firm.bocw_no, null],
  }[key];
  const ok =
    key === "BOCW" ? Boolean(reference) : Boolean(to && to >= lastDay(p));
  return {
    state: ok ? "OK" : "MISSING",
    reference: reference ?? "",
    validTo: to ?? null,
  };
}
export function itemsOf(firm, p, row) {
  const saved = JSON.parse(row?.items ?? "{}");
  return keys.map((key) => {
    const own = saved[key],
      item =
        own ??
        (kinds[key].register
          ? registered(firm, key, p)
          : { state: "MISSING", reference: "" });
    return {
      key,
      label: kinds[key].label,
      register: !!kinds[key].register,
      ...item,
      word: itemStates[item.state],
    };
  });
}
// The minimum of the state, as HR approved it for this project. The trade's
// own rate goes before the rate of the skill.
function minimumOf(g, w, p) {
  const rates = g.s.all(
    `SELECT r.trade,r.skill,r.minimum_paise FROM hr_wages r
     JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type='HR_WAGE' AND w.doc_id=r.id AND w.status='APPROVED' AND w.deleted_at IS NULL
     WHERE r.company_id=? AND r.project_id=? AND r.effective_on<=? AND r.contractor IS NULL AND r.deleted_at IS NULL ORDER BY r.effective_on DESC`,
    g.s.c,
    g.projectId,
    lastDay(p),
  );
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  return (
    rates.find((r) => same(r.trade, w.category) && same(r.skill, w.skill)) ??
    rates.find((r) => same(r.skill, w.skill))
  )?.minimum_paise;
}
export const wagesOf = (g, p, row) =>
  JSON.parse(row?.wages ?? "[]").map((w) => {
    const minimumPaise = minimumOf(g, w, p) ?? null;
    return {
      ...w,
      minimumPaise,
      word:
        minimumPaise == null
          ? "No minimum set"
          : w.ratePaise < minimumPaise
            ? "Below minimum"
            : "OK",
    };
  });
export const statusOf = (g, p, row) =>
  row?.state === "VERIFIED"
    ? "Verified"
    : row?.state === "ENTERED"
      ? "Waiting for verification"
      : row?.state === "RETURNED"
        ? "Sent back"
        : dueOn(g, p) < g.day
          ? "Missing"
          : "Not due yet";
function paper(g, id) {
  try {
    const f = files(g.deps).get(g.actor, id);
    return { file: f.name, url: f.previewUrl ?? f.downloadUrl };
  } catch (e) {
    if ([403, 404].includes(e.status)) return {};
    throw e;
  }
}
const nameOf = (g, id) => g.s.person(id)?.name ?? "";
export function monthOf(g, firm, p) {
  const row = complianceRow(g, firm.id, p),
    items = itemsOf(firm, p, row);
  const status = statusOf(g, p, row),
    open =
      !row ||
      ["DRAFT", "RETURNED", "ENTERED"].includes(row.state) ||
      gaps(items, wagesOf(g, p, row)).length > 0;
  return {
    id: row?.id ?? null,
    version: row?.version ?? 0,
    firmId: firm.id,
    firm: firm.name,
    reference: firm.reference,
    month: p,
    dueOn: dueOn(g, p),
    items: items.map((i) => ({
      ...i,
      ...(i.fileId && paper(g, i.fileId)),
    })),
    wages: wagesOf(g, p, row),
    status,
    remark: row?.remark ?? "",
    entered: row?.entered_by
      ? { by: nameOf(g, row.entered_by), at: row.entered_at }
      : null,
    verified: row?.verified_by
      ? { by: nameOf(g, row.verified_by), at: row.verified_at }
      : null,
    history: JSON.parse(row?.history ?? "[]"),
    canEnter: g.enabled && open && actsAs(g, "enter"),
    canVerify:
      g.enabled &&
      row?.state === "ENTERED" &&
      actsAs(g, "verify") &&
      row.entered_by !== g.actor.userId,
  };
}
// The items that still hold a payment, whoever has seen them.
export const gaps = (items, wages) => [
  ...items
    .filter((i) => i.state === "MISSING")
    .map((i) => ({ item: i.key, label: i.label, words: i.label + " missing" })),
  ...wages
    .filter((w) => w.word === "Below minimum")
    .map((w) => ({
      item: "MINWAGE",
      label: "Minimum wages",
      words: "Wages below the minimum: " + w.category,
    }))
    .slice(0, 1),
];
const noted = (row, what, g, words = "") =>
  JSON.stringify([
    ...JSON.parse(row?.history ?? "[]"),
    { what, at: instant(g.deps), by: g.actor.name, ...(words && { words }) },
  ]);
const taskId = (id) => "ctr:compliance:" + id;
export function saveMonth(d, r, key) {
  const b = r.body || {},
    g = labourScope(d, r.actor, b.projectId),
    { s } = g;
  switchedOn(g);
  check(actsAs(g, "enter"), 403, "Subcontracts access denied");
  const firm = firmHere(g, b.subcontractorId),
    p = b.month;
  check(isMonth(p) && p < month(g.day), 422, "Choose a month that is over");
  const old = complianceRow(g, firm.id, p) ?? null,
    before = itemsOf(firm, p, old);
  check((b.version ?? 0) === (old?.version ?? 0), 409, "Record changed");
  check(
    old?.state !== "VERIFIED" || gaps(before, wagesOf(g, p, old)).length > 0,
    409,
    "The proofs of this month are verified",
  );
  check(b.items && typeof b.items === "object", 422, "Check the entry");
  const items = JSON.parse(old?.items ?? "{}"),
    added = [];
  for (const [k, x] of Object.entries(b.items)) {
    check(
      keys.includes(k) && Object.hasOwn(itemStates, x?.state ?? ""),
      422,
      "Choose OK, Missing or Not applicable",
    );
    // What the register proves is not typed here.
    check(
      !kinds[k].register || x.state === "NA",
      422,
      "Change this in the subcontractor's registration",
    );
    const reference = typeof x.reference === "string" ? x.reference.trim() : "",
      fileId = x.fileId || items[k]?.fileId || null;
    check(
      x.state === "MISSING" || (reference && reference.length <= 200),
      422,
      x.state === "NA" ? "Say why it does not apply" : "Enter the reference",
    );
    check(x.state !== "OK" || fileId, 422, "Add a file for each proof that is OK");
    if (x.state === "OK" && fileId !== items[k]?.fileId)
      added.push([k, fileId]);
    items[k] = {
      state: x.state,
      reference,
      ...(x.state === "OK" && { fileId }),
    };
  }
  // A register item that applies again follows the register.
  for (const k of keys)
    if (kinds[k].register && items[k] && !Object.hasOwn(b.items, k))
      delete items[k];
  const wages = b.wages ?? JSON.parse(old?.wages ?? "[]");
  check(
    Array.isArray(wages) &&
      wages.length <= 40 &&
      wages.every(
        (w) =>
          valid(w?.category) &&
          skills.includes(w.skill) &&
          Number.isSafeInteger(w.ratePaise) &&
          w.ratePaise > 0,
      ),
    422,
    "Check the daily wages",
  );
  if (b.submit) {
    check(
      keys.every((k) => kinds[k].register || items[k]),
      422,
      "Say OK, Missing or Not applicable for each proof",
    );
    check(
      items.WAGES?.state !== "OK" || wages.length,
      422,
      "Enter the daily wage of each category from the register",
    );
  }
  const id = s.save(
    table,
    {
      ...(!old && {
        project_id: g.projectId,
        subcontractor_id: firm.id,
        period: p,
      }),
      items: JSON.stringify(items),
      wages: JSON.stringify(
        wages.map((w) => ({
          category: w.category.trim(),
          skill: w.skill,
          ratePaise: w.ratePaise,
        })),
      ),
      state: b.submit ? "ENTERED" : "DRAFT",
      verified_by: null,
      verified_at: null,
      ...(b.submit && {
        entered_by: r.actor.userId,
        entered_at: instant(d),
        remark: null,
        history: noted(old, "Entered", g),
      }),
    },
    old,
  );
  for (const [k, fileId] of added)
    files(d).attach(
      r.actor,
      { entityType: table, entityId: id, fileId, kind: k },
      key + "-" + k,
    );
  s.finish(taskId(id));
  if (b.submit) {
    const next =
      s.role("COMMGR", g.projectId, r.actor.userId) ??
      s.role("HRMGR", g.projectId, r.actor.userId);
    if (next) ask(g, id, next.id, firm, p, "Verify the monthly proofs");
  }
  return monthOf(g, firm, p);
}
function ask(g, id, who, firm, p, title) {
  const old = g.s.find("ui_work_items", taskId(id));
  if (old)
    return g.s.save(
      "ui_work_items",
      {
        user_id: who,
        title: firm.name + " · " + title,
        due: offset(g.day, 2),
        completed_at: null,
      },
      old,
    );
  g.s.assign(
    taskId(id),
    who,
    g.projectId,
    "ctr",
    firm.name + " · " + title,
    p,
    offset(g.day, 2),
    compliancePath + "?id=" + firm.id + "&project=" + g.projectId,
    view,
  );
}
export function verifyMonth(d, r) {
  const base = store(d, r.actor),
    row = base.find(table, r.params.id),
    b = r.body || {};
  check(row, 404, "Record unavailable");
  const g = labourScope(d, r.actor, row.project_id),
    { s } = g,
    back = b.action === "return";
  switchedOn(g);
  check(
    actsAs(g, "verify"),
    403,
    "The Commercial Manager or the HR Manager verifies",
  );
  check(row.state === "ENTERED", 409, "The proofs are not waiting");
  check(
    row.entered_by !== r.actor.userId,
    403,
    "A second person verifies the proofs",
  );
  check(b.version === row.version, 409, "Record changed");
  check(["verify", "return"].includes(b.action), 422, "Check the decision");
  check(!back || valid(b.reason), 422, "Give a reason");
  const firm = firmHere(g, row.subcontractor_id),
    // The register is copied, so a later renewal does not change this month.
    items = Object.fromEntries(
      itemsOf(firm, row.period, row).map((i) => [
        i.key,
        {
          state: i.state,
          reference: i.reference,
          ...(i.fileId && { fileId: i.fileId }),
          ...(i.validTo && { validTo: i.validTo }),
        },
      ]),
    );
  s.save(
    table,
    back
      ? {
          state: "RETURNED",
          remark: b.reason.trim(),
          history: noted(row, "Sent back", g, b.reason.trim()),
        }
      : {
          state: "VERIFIED",
          items: JSON.stringify(items),
          verified_by: r.actor.userId,
          verified_at: instant(d),
          history: noted(row, "Verified", g),
        },
    row,
  );
  if (back)
    ask(g, row.id, row.entered_by, firm, row.period, "Proofs sent back");
  else s.finish(taskId(row.id));
  return monthOf(g, firm, row.period);
}
export const complianceFiles = (d) => (a, id) => {
  const row = store(d, a).find(table, id);
  if (!row) return null;
  let g;
  try {
    g = labourScope(d, a, row.project_id);
  } catch {
    return { projectId: row.project_id, canView: false };
  }
  return {
    projectId: row.project_id,
    canView: true,
    canAttach: row.state !== "VERIFIED" && actsAs(g, "enter"),
    canRemove: false,
    attachmentKinds: keys,
  };
};
