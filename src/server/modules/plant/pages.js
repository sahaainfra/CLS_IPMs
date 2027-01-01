import { fuelRead, deliveries } from "./diesel.js";
import { machineUnits, meterPhotos, detailFields } from "./shifts.js";
import { fleetPage } from "../../../shared/fleet.js";
import { fleetData } from "./fleet.js";
import { warning } from "./documents.js";
import { worksOf } from "./works.js";
import { forms, operation, formKind } from "../../../shared/plantPages.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { offset, today } from "../updates/store.js";
import { entries, ledger, pageScope } from "./entries.js";
import { projectRegister } from "./service.js";
const qty = (n) =>
  (n / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 });
const use = (running, available) =>
  Math.round((running * 100) / available) + "%";
function document(e, s) {
  const receipt =
    e.kind === "fuel-issue" && s.find("plant_fuel_receipts", e.id);
  const editable =
    e.created_by === s.me && ["DRAFT", "RETURNED"].includes(e.state);
  return {
    id: e.id,
    projectId: e.project_id,
    kind: e.kind,
    day: e.day,
    through: e.through_on,
    title: e.tag ? e.machine + " " + e.tag : e.note,
    meta: [
      e.number,
      e.shift,
      e.through_on && e.day + " – " + e.through_on,
      e.shift && qty(e.closing_milli) + (e.meter === "KM" ? " km" : " h"),
      e.store_id && qty(e.litres_milli) + " L",
    ]
      .filter(Boolean)
      .join(" · "),
    state: e.state,
    number: e.number,
    owner: e.maker,
    note: e.note,
    request: e.requisition,
    store: e.depot,
    tag: e.site_tag,
    ownership: e.hired == null ? null : e.hired ? "Hired" : "Owned",
    available: e.shift ? qty(e.available_milli) + " h" : null,
    meter: e.shift
      ? qty(e.opening_milli) +
        " – " +
        qty(e.closing_milli) +
        (e.meter === "KM" ? " km" : " h")
      : null,
    utilisation: e.shift
      ? use(
          e.working_milli ?? e.closing_milli - e.opening_milli,
          e.available_milli,
        )
      : null,
    docType: e.instance ? e.doc_type : undefined,
    photoSlots:
      e.shift || e.kind === "fuel-dip"
        ? meterPhotos(s, e.id).map((f) => f.position)
        : undefined,
    editable,
    version: e.version,
    fields: editable
      ? {
          day: e.day,
          note: e.note,
          through: e.through_on,
          requestId: e.request_id,
          tag: e.site_tag,
          ownership: e.hired ? "Hired" : "Owned",
          ...(receipt ? { slip: receipt.slip, line: receipt.line } : {}),
          ...(e.shift ? detailFields(s, e) : {}),
          shift: e.shift,
          machineId: e.machine_id,
          storeId: e.store_id,
          litres: e.litres_milli / 1000,
          opening: e.opening_milli / 1000,
          closing: e.closing_milli / 1000,
          available: e.available_milli / 1000,
        }
      : undefined,
  };
}
function projectPage(deps, s, p, key, q) {
  const g = projectRegister(deps, s, p),
    projectId = p.code,
    all = entries(s, projectId);
  const fleet = g.lists.machinesOnSite;
  const approved = all.filter((e) => e.state === "APPROVED");
  const stores = s.all(
    "SELECT id,name FROM proj_stores WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY name",
    s.c,
    projectId,
  );
  const kind = formKind(key);
  if (kind) {
    const machines = ["allocations", "logs", "fuel-issue"].includes(kind)
      ? fleet.map((m) => ({
          id: m.id,
          name: m.title,
          code: m.code,
          machineType: m.machineType,
          ...(kind === "logs" ? machineUnits(s, m.id) : {}),
          warning: warning(g, m.id),
        }))
      : [];
    const requests =
      kind === "allocations"
        ? approved
            .filter((e) => e.kind === "requisitions")
            .map((e) => ({
              id: e.id,
              name:
                e.number +
                " · " +
                e.note +
                " · " +
                e.day +
                " – " +
                e.through_on,
            }))
        : [];
    const drafts = all
      .filter(
        (e) =>
          e.kind === kind &&
          e.created_by === s.me &&
          ["DRAFT", "RETURNED"].includes(e.state),
      )
      .map((e) => document(e, s));
    return {
      rows: drafts,
      choices: {
        projectId,
        machines,
        stores: kind.startsWith("fuel-") ? stores : [],
        requests,
        works: kind === "logs" ? worksOf(s, projectId) : [],
        hoursPerDay:
          kind === "logs"
            ? s.one(
                "SELECT available_hours_per_day FROM plant_rate_settings WHERE company_id=? AND deleted_at IS NULL",
                s.c,
              )?.available_hours_per_day
            : undefined,
        day: today(deps),
      },
    };
  }
  const rows = [];
  const push = (r) => rows.push({ projectId, ...r });
  if (key === "equipment")
    for (const m of fleet) {
      const asset = approved.find(
        (e) => e.kind === "equipment" && e.id === m.id,
      );
      push({
        ...m,
        meta: m.code,
        ...(asset
          ? { docType: "PLANT_ENTRY", owner: asset.maker, day: asset.day }
          : {}),
      });
    }
  if (
    [
      "equipment",
      "requisitions",
      "allocations",
      "logs",
      "log-verification",
      "fuel-issues",
      "fuel-tanks",
    ].includes(key)
  ) {
    const type =
      {
        "log-verification": "logs",
        "fuel-issues": "fuel-issue",
        "fuel-tanks": "fuel-dip",
      }[key] || key;
    for (const e of all) {
      if (
        e.kind !== type ||
        (type === "equipment" && e.state === "APPROVED") ||
        (e.state === "DRAFT" && e.created_by !== s.me)
      )
        continue;
      if (
        key === "log-verification" &&
        !["SUBMITTED", "RETURNED"].includes(e.state)
      )
        continue;
      const row = document(e, s);
      row.machineId = e.machine_id;
      if (key === "allocations" && warning(g, e.machine_id))
        row.meta += " · " + warning(g, e.machine_id);
      push(row);
    }
    if (type === "logs")
      for (const r of g.observations.filter((r) => r.kind === "shift")) {
        if (
          key === "log-verification" &&
          !["SUBMITTED", "RETURNED"].includes(r.approval)
        )
          continue;
        push({
          id: r.id,
          title: r.title,
          machineId: r.machineId,
          day: r.due,
          meta: r.number + " · " + r.reference,
          number: r.number,
          owner: r.owner,
          state: r.approval || r.state,
          docType: r.instanceId ? "PLANT_RECORD" : undefined,
          link: r.link,
        });
      }
  }
  if (key === "gantt") {
    const from = q.from || g.day;
    const days = Array.from({ length: 7 }, (_, i) => offset(from, i));
    for (const m of fleet) {
      const bookings = approved.filter(
        (e) => e.kind === "allocations" && e.machine_id === m.id,
      );
      const repair = g.lists.repairs.find(
        (r) =>
          r.machineId === m.id &&
          !["APPROVED", "WITHDRAWN", "REJECTED"].includes(r.approval),
      );
      const cells = days.map((day) =>
        repair && day >= repair.due
          ? "under repair"
          : bookings.find((e) => e.day <= day && e.through_on >= day)?.note ||
            "",
      );
      push({
        ...m,
        day: from,
        days,
        cells,
        meta: m.code,
        state: cells.includes("under repair")
          ? "under repair"
          : cells.some(Boolean)
            ? "Allocated"
            : "Free",
      });
    }
  }
  if (key === "utilisation") {
    for (const x of s.all(
      "SELECT * FROM plant_weekly_use WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
      s.c,
      projectId,
    ))
      push({
        id: x.id,
        title: x.category,
        day: x.through_on,
        state: use(x.running_minutes, x.available_minutes),
        meta:
          (x.running_minutes / 60).toLocaleString("en-IN") +
          " / " +
          (x.available_minutes / 60).toLocaleString("en-IN") +
          " h",
        note: "Weekly total",
      });
    for (const e of approved.filter((e) => e.kind === "logs")) {
      const d = document(e, s);
      push({
        ...d,
        state: d.utilisation,
        meta:
          qty(e.working_milli ?? e.closing_milli - e.opening_milli) +
          " / " +
          qty(e.available_milli) +
          " h · " +
          e.shift,
      });
    }
  }
  if (["fuel-tanks", "fuel-anomalies", "fuel-reports"].includes(key)) {
    for (const tank of stores) {
      const fuel = [...approved, ...deliveries(s, projectId)].filter(
        (e) => e.store_id === tank.id,
      );
      const { stock, issued, movements } = ledger(fuel);
      const current = movements.at(-1);
      if (key === "fuel-anomalies") {
        for (const r of movements.filter((m) => m.variance))
          push({
            ...document(r, s),
            title: tank.name,
            state: "Dip variance",
            meta: qty(r.variance) + " L",
            expected: qty(r.expected) + " L",
            actual: qty(r.litres_milli) + " L",
          });
      } else
        rows.unshift({
          id: tank.id,
          projectId,
          title: tank.name,
          day: current?.day,
          state: stock == null ? "No dip" : qty(stock) + " L",
          meta: qty(issued) + " L issued",
          issued: qty(issued) + " L",
          actual: stock == null ? null : qty(stock) + " L",
          expected:
            current?.expected == null ? null : qty(current.expected) + " L",
          variance:
            current?.variance == null ? null : qty(current.variance) + " L",
          summary: true,
        });
    }
    if (key === "fuel-anomalies" && !q.from && !q.to)
      for (const r of g.lists.dieselOverLimit)
        push({ ...r, meta: r.reference, day: r.due });
  }
  return { rows };
}
export function readPage(deps, a, key, q, record = false) {
  const { projects, s } = pageScope(
    deps,
    a,
    fleetPage(key) || operation(key),
    q.projectId,
  );
  const {
    page = "1",
    size = "50",
    search = "",
    sort = "",
    status = "",
    from = "",
  } = q;
  check(
    [page, size].every(
      (v) => typeof v === "string" && /^[1-9]\d{0,5}$/.test(v),
    ) &&
      +size <= 100 &&
      typeof search === "string" &&
      search.length <= 120 &&
      typeof status === "string" &&
      status.length < 60 &&
      ["", "name", "oldest"].includes(sort) &&
      (from === "" || (date(from) && from < "9999-12-25")),
    422,
    "Invalid list filters",
  );
  const parts = projects.map((p) =>
    fleetPage(key)
      ? fleetData(deps, a, s, p, key, q)
      : projectPage(deps, s, p, key, q),
  );
  let rows = parts.flatMap((x) => x.rows);
  if (rows.some((r) => r.machineId)) {
    const machines = new Map(
      projects.flatMap((p) =>
        projectRegister(deps, s, p).lists.machinesOnSite.map((m) => [m.id, m]),
      ),
    );
    for (const r of rows) {
      const m = machines.get(r.machineId);
      if (m) {
        r.machineType = m.machineType;
        r.assetCode = m.code;
      }
    }
  }
  if (key === "fuel-anomalies" && (q.from || q.to)) {
    for (const r of fuelRead(deps, a, "over-limit", q).rows)
      rows.push({
        ...r,
        id: r.observation ?? r.machineId,
        state: "Over limit",
        day: r.due,
        meta: r.from + " – " + r.to,
      });
  }
  if (record) {
    check(valid(q.id), 422, "Choose a record");
    const row = rows.find((r) => r.id === q.id);
    check(row, 404, "Record unavailable");
    return row;
  }
  if (key === "fuel-reports" && q.include === "comparison") {
    const show = (v) => (v == null ? "—" : qty(v));
    const read = (kind) => fuelRead(deps, a, kind, q).rows;
    for (const r of read("consumption").filter(
      (r) => r.due || r.issuedMilli || r.idleRate != null,
    )) {
      rows.push({
        projectId: r.projectId,
        title: r.title,
        day: r.to,
        meta:
          "Running " +
          show(r.runningRate) +
          " / " +
          show(r.limit) +
          " L/h · Idle " +
          show(r.idleRate) +
          " / " +
          show(r.idleLimit) +
          " L/h",
        state: r.overLimit ? "Over limit" : "Recorded",
        issued: show(r.issuedMilli),
        actual: show(r.litresMilli),
      });
    }
    for (const r of read("reconciliation")) {
      rows.push({
        projectId: r.projectId,
        title: r.name,
        day: r.to,
        meta:
          "Opening " +
          show(r.openingMilli) +
          " · Received " +
          show(r.receivedMilli),
        state: "Tank book",
        issued: show(r.issuedMilli),
        actual: show(r.dipMilli),
        expected: show(r.bookMilli),
        variance: show(r.differenceMilli),
      });
    }
    for (const r of read("matching")) {
      rows.push({
        projectId: r.projectId,
        title: r.tag,
        day: r.day,
        meta:
          r.slip +
          " / " +
          r.line +
          " · " +
          (r.storeCertifiedBy ?? r.reason) +
          " · " +
          (r.machineCertifiedBy ?? "Pending"),
        state: "Slip",
        issued: show(r.storeMilli),
        actual: show(r.machineMilli),
        variance: show(r.differenceMilli),
      });
    }
  }
  const states = [...new Set(rows.map((r) => r.state))];
  rows = rows.filter(
    (r) =>
      (!status || r.state === status) &&
      [r.title, r.meta, r.projectId, r.note, r.tag, r.owner]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  rows.sort(
    (a, b) =>
      Number(!!b.summary) - Number(!!a.summary) ||
      (sort === "name"
        ? a.title.localeCompare(b.title)
        : (b.day || "").localeCompare(a.day || "") *
          (sort === "oldest" ? -1 : 1)) ||
      a.title.localeCompare(b.title),
  );
  return {
    projects,
    choices: parts.map((p) => p.choices).filter(Boolean),
    states,
    rows: rows.slice((page - 1) * size, page * size),
    page: +page,
    size: +size,
    total: rows.length,
  };
}
