import { operation } from "../../../shared/plantPages.js";
import { entries, pageScope, ledger, field } from "./entries.js";
import { projectRegister } from "./service.js";
import { offset, instant } from "../updates/store.js";
import { date } from "../hr/validators.js";
import { check, valid } from "../eng/validators.js";
import { can } from "../../platform/authz/index.js";
import { fuelLine } from "../inv/machines.js";
const sum = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
const measured = (fuel, hours) =>
  hours ? Math.round((fuel * 1000) / hours) : null;
const inRange = (r, from, to) => r.day >= from && r.day <= to;
export function consumption(s, projectId, fleet, observations, from, to) {
  const approved = entries(s, projectId).filter(
    (r) => r.state === "APPROVED" && inRange(r, from, to),
  );
  const norms = s.all(
    "SELECT p.machine_id,p.limit_milli,u.idle_limit_milli FROM plant_profiles p LEFT JOIN plant_machine_units u ON u.id=p.machine_id AND u.deleted_at IS NULL WHERE p.company_id=? AND p.project_id=? AND p.deleted_at IS NULL",
    s.c,
    projectId,
  );
  return fleet.map((m) => {
    const id = m.id,
      group = approved.filter((e) => e.machine_id === id);
    const shifts = group.filter((e) => e.kind === "logs");
    const readings = observations
      .filter(
        (o) =>
          o.machineId === id &&
          o.litresPerHourMilli != null &&
          o.due >= from &&
          o.due <= to,
      )
      .sort((a, b) => a.due.localeCompare(b.due));
    const running = readings.filter((o) => o.kind !== "idle").at(-1),
      idle = readings.filter((o) => o.kind === "idle").at(-1);
    const norm = norms.find((x) => x.machine_id === id);
    const runningMilli = shifts.reduce(
        (n, e) => n + (e.working_milli ?? e.closing_milli - e.opening_milli),
        0,
      ),
      idleMilli = sum(shifts, "idle_milli");
    const issuedMilli = sum(group, "litres_milli"),
      idleFuelMilli = sum(shifts, "idle_diesel_milli");
    // Issues corroborate the log. Never add a second copy of the same fuel.
    const litresMilli = sum(shifts, "diesel_milli") || issuedMilli;
    const runningRate =
      measured(litresMilli - idleFuelMilli, runningMilli) ??
      running?.litresPerHourMilli ??
      null;
    const idleRate =
      measured(idleFuelMilli, idleMilli) ?? idle?.litresPerHourMilli ?? null;
    const limit = norm?.limit_milli ?? running?.limitMilli,
      idleLimit = norm?.idle_limit_milli ?? idle?.limitMilli ?? limit;
    const overLimit = !!(
      (limit && runningRate > limit) ||
      (idleLimit && idleRate > idleLimit)
    );
    const source = idleLimit && idleRate > idleLimit ? idle : running;
    const due = shifts.at(-1)?.day ?? source?.due;
    return {
      machineId: id,
      projectId,
      title: m.title,
      tag: m.tag,
      runningMilli,
      idleMilli,
      litresMilli,
      issuedMilli,
      idleFuelMilli,
      runningRate,
      idleRate,
      limit,
      idleLimit,
      overLimit,
      due,
      observation: source?.id,
    };
  });
}
export function saveReceipt(s, id, b, number) {
  field(!b.slip || valid(b.slip), "slip", "Check slip number");
  field(
    !b.line || /^[1-9]\d{0,5}$/.test(String(b.line)),
    "line",
    "Check slip line",
  );
  const old = s.find("plant_fuel_receipts", id);
  check(!old?.store_issue_line_id, 409, "Store issue already matched");
  s.save(
    "plant_fuel_receipts",
    { slip: b.slip?.trim() || number, line: Number(b.line || 1) },
    old,
    id,
  );
}
// Called by the Stores posting transaction once its line has been certified.
export function linkStoreIssue(s, projectId, id, line) {
  const e = s.find("plant_entries", id),
    receipt = s.find("plant_fuel_receipts", id);
  check(
    e?.project_id === projectId &&
      e.kind === "fuel-issue" &&
      receipt?.slip === line.slip &&
      receipt.line === line.line &&
      valid(line.id) &&
      Number.isSafeInteger(line.litresMilli) &&
      line.litresMilli > 0 &&
      valid(line.certifiedBy) &&
      valid(line.certifiedAt),
    422,
    "Check the store issue line",
  );
  if (
    receipt.store_issue_line_id === line.id &&
    receipt.store_milli === line.litresMilli
  )
    return;
  check(
    !receipt.store_issue_line_id &&
      !s.one(
        "SELECT id FROM plant_fuel_receipts WHERE company_id=? AND store_issue_line_id=?",
        s.c,
        line.id,
      ),
    409,
    "Line already linked",
  );
  s.save(
    "plant_fuel_receipts",
    {
      store_issue_line_id: line.id,
      store_milli: line.litresMilli,
      store_certified_by: line.certifiedBy,
      store_certified_at: line.certifiedAt,
    },
    receipt,
  );
}
// The diesel slip of Stores that a fuel entry names. It is matched when the
// Project Manager has approved the entry.
export function matchStoreIssue(s, projectId, id) {
  const e = s.find("plant_entries", id),
    receipt = s.find("plant_fuel_receipts", id);
  if (!receipt || receipt.store_issue_line_id) return;
  const given = fuelLine(s, projectId, receipt);
  if (given?.machineId !== e.machine_id) return;
  linkStoreIssue(s, projectId, id, {
    id: given.id,
    slip: receipt.slip,
    line: receipt.line,
    litresMilli: given.milli,
    certifiedBy: given.by,
    certifiedAt: given.at,
  });
}
// Why a fuel entry has no store side yet.
function openWords(s, projectId, r, receipt) {
  const given = receipt && fuelLine(s, projectId, receipt);
  return !given
    ? "No store issue with this slip number"
    : given.machineId !== r.machine_id
      ? "The slip is for another machine"
      : "Matched when the entry is approved";
}
function matching(s, p, from, to) {
  return entries(s, p)
    .filter(
      (r) =>
        r.kind === "fuel-issue" && r.state !== "DRAFT" && inRange(r, from, to),
    )
    .map((r) => {
      const f = s.find("plant_fuel_receipts", r.id);
      const cert =
        r.state === "APPROVED"
          ? s.one(
              "SELECT actor_name AS name,created_at AS at FROM wf_history WHERE instance_id=? AND action='approve' ORDER BY ordinal DESC LIMIT 1",
              r.instance,
            )
          : null;
      return {
        id: r.id,
        projectId: p,
        day: r.day,
        tag: r.tag,
        slip: f?.slip ?? r.number,
        line: f?.line ?? 1,
        storeIssueLineId: f?.store_issue_line_id ?? null,
        storeMilli: f?.store_milli ?? null,
        machineMilli: r.litres_milli,
        differenceMilli:
          f?.store_milli == null ? null : r.litres_milli - f.store_milli,
        storeCertifiedBy: f?.store_certified_by ?? null,
        storeCertifiedAt: f?.store_certified_at ?? null,
        machineCertifiedBy: cert?.name ?? null,
        machineCertifiedAt: cert?.at ?? null,
        reason: f?.store_issue_line_id ? null : openWords(s, p, r, f),
      };
    });
}
export function deliveries(s, p) {
  return s.all(
    "SELECT *, 'receipt' AS kind FROM plant_tank_receipts WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    s.c,
    p,
  );
}
function reconcile(s, p, tank, from, to) {
  const history = [
    ...entries(s, p).filter((e) => e.state === "APPROVED"),
    ...deliveries(s, p),
  ]
    .filter((e) => e.store_id === tank.id && e.day <= to)
    .sort((a, b) => a.day.localeCompare(b.day));
  const before = history.filter((e) => e.day < from),
    period = history.filter((e) => e.day >= from);
  const first = period.find((e) => e.kind === "fuel-dip");
  const prior = ledger(before).stock;
  const openingMilli = prior ?? first?.litres_milli ?? null;
  const moves =
    prior == null ? period.filter((e) => e.day > first?.day) : period;
  const receivedMilli = sum(
      moves.filter((e) => e.kind === "receipt"),
      "litres_milli",
    ),
    issuedMilli = sum(
      moves.filter((e) => e.kind === "fuel-issue"),
      "litres_milli",
    );
  const bookMilli =
    openingMilli == null ? null : openingMilli + receivedMilli - issuedMilli;
  const dip = moves.find((e) => e.kind === "fuel-dip" && e.day === to);
  const dipMilli = dip?.litres_milli ?? null,
    differenceMilli = dip && bookMilli != null ? dipMilli - bookMilli : null;
  return {
    tankId: tank.id,
    projectId: p,
    name: tank.name,
    from,
    to,
    openingDay: prior == null ? first?.day : offset(from, -1),
    openingMilli,
    receivedMilli,
    issuedMilli,
    bookMilli,
    dipMilli,
    differenceMilli,
    differencePercent:
      bookMilli && differenceMilli != null
        ? Number(((differenceMilli * 100) / bookMilli).toFixed(2))
        : null,
  };
}
export function fuelRead(deps, a, key, q) {
  const { s, projects } = pageScope(
    deps,
    a,
    operation("fuel-reports"),
    q.projectId,
  );
  const days = q.days ?? "7";
  check(
    typeof days === "string" && /^[1-9]\d{0,2}$/.test(days) && +days <= 365,
    422,
    "Choose 1 to 365 days",
  );
  const rows = projects.flatMap((p) => {
    const g = projectRegister(deps, s, p);
    const to = q.to ?? g.day;
    check(date(to), 422, "Check end date");
    const from = q.from ?? offset(to, 1 - Number(days));
    check(date(from) && from <= to, 422, "Check date range");
    if (key === "matching") return matching(s, p.code, from, to);
    if (key === "reconciliation")
      return s
        .all(
          "SELECT id,name FROM proj_stores WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
          s.c,
          p.code,
        )
        .filter((t) => !q.tankId || t.id === q.tankId)
        .map((t) => reconcile(s, p.code, t, from, to));
    const reviews = s.all(
      "SELECT * FROM plant_fuel_reviews WHERE company_id=? AND start_on=? AND end_on=? AND deleted_at IS NULL",
      s.c,
      from,
      to,
    );
    return consumption(
      s,
      p.code,
      g.lists.machinesOnSite,
      g.observations,
      from,
      to,
    )
      .filter((r) => key !== "over-limit" || r.overLimit)
      .map((r) => {
        const review = reviews.find((v) => v.machine_id === r.machineId);
        return {
          ...r,
          from,
          to,
          explanation: review?.explanation,
          confirmed: !!review?.confirmed_by,
          mayExplain: can(a, "plant.machine.create", { projectId: p.code }),
          mayConfirm:
            review &&
            review.created_by !== s.me &&
            can(a, "plant.log.approve", { projectId: p.code }),
        };
      });
  });
  check(!q.tankId || rows.length, 403, "Tank access denied");
  return { rows, total: rows.length };
}
export function reviewFuel(deps, a, b) {
  const { s } = pageScope(deps, a, operation("fuel-anomalies"), b.projectId);
  const r = fuelRead(deps, a, "over-limit", b).rows.find(
    (x) => x.machineId === b.machineId && x.projectId === b.projectId,
  );
  check(r, 422, "Choose an over-limit machine");
  const old = s.one(
    "SELECT * FROM plant_fuel_reviews WHERE company_id=? AND machine_id=? AND start_on=? AND end_on=?",
    s.c,
    b.machineId,
    r.from,
    r.to,
  );
  check(!old?.confirmed_by, 409, "Already confirmed");
  if (b.action === "confirm") {
    check(r.mayConfirm, 403, "A different reviewer must confirm");
    s.save(
      "plant_fuel_reviews",
      { confirmed_by: s.me, confirmed_at: instant(deps) },
      old,
    );
  } else {
    check(
      r.mayExplain && (!old || old.created_by === s.me),
      403,
      "Explanation denied",
    );
    check(
      b.action === "explain" && valid(b.explanation),
      422,
      "Explain the excess",
    );
    s.save(
      "plant_fuel_reviews",
      {
        machine_id: b.machineId,
        start_on: r.from,
        end_on: r.to,
        explanation: b.explanation.trim(),
      },
      old,
    );
  }
  return { state: b.action === "confirm" ? "Confirmed" : "Explained" };
}
