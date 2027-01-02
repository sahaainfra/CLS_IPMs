import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { offset } from "../updates/store.js";
import {
  accounts,
  advance,
  retention,
  scope,
  bgTable,
  partsTable,
  guarantees,
  setting,
  role,
  terms,
  endOfPeriod,
  portions,
} from "./financeLedger.js";

function history(g, action, reason) {
  return { action, by: g.actor.name, day: g.day, reason };
}
function sync(g) {
  const { s, o } = g;
  const current = guarantees(g).find(
    (x) => x.purpose === "ADVANCE" && x.checked && !x.returned,
  );
  if (current && current.amount >= accounts(g).left)
    s.save(
      "ctr_work_orders",
      { guarantee_no: current.number, guarantee_to: current.validTo },
      o,
    );
}
export function receive(d, r) {
  const b = r.body,
    g = scope(d, r.actor, advance, b.workOrderId),
    { s, o, projectId } = g;
  check(
    role(g, "QS", "ACC", "ACCMGR"),
    403,
    "Only Finance or the quantity surveyor can record a guarantee",
  );
  check(
    (!b.projectId || b.projectId === projectId) &&
      (!b.direction || b.direction === "RECEIVED") &&
      ["ADVANCE", "RETENTION", "SECURITY"].includes(b.purpose) &&
      valid(b.bank) &&
      typeof b.number === "string" &&
      /^[a-zA-Z0-9/-]{4,64}$/.test(b.number) &&
      date(b.validTo) &&
      b.validTo >= g.day &&
      Number.isSafeInteger(b.amountPaise) &&
      b.amountPaise > 0,
    422,
    "Check the bank guarantee",
  );
  const id = s.save(bgTable, {
    project_id: projectId,
    work_order_id: o.id,
    bank: b.bank.trim(),
    last_four: b.number.slice(-4),
    purpose: b.purpose,
    amount_paise: b.amountPaise,
    valid_to: b.validTo,
  });
  return guarantees(g).find((x) => x.id === id);
}
export function guaranteeAction(d, r) {
  const b = r.body,
    g = scope(d, r.actor, advance, null, bgTable, r.params.id),
    { s, o, paper: bg, day } = g;
  const { left } = accounts(g),
    data = {},
    action = b.action;
  check(bg.version === b.version, 409, "Record changed");
  check(
    [
      "CHECK",
      "EXTEND",
      "REDUCE",
      "INVOKE",
      "ACCEPT",
      "DECLINE",
      "RETURN",
    ].includes(action),
    422,
    "Choose an action",
  );
  check(!bg.returned_on, 409, "The guarantee was returned");
  if (action === "CHECK") {
    check(role(g, "ACCMGR", "ACC"), 403, "Finance checks the guarantee");
    check(bg.valid_to >= day, 409, "Guarantee expired");
    data.checked_by = g.actor.userId;
    data.checked_on = day;
  } else if (action === "EXTEND") {
    check(
      role(g, "QS", "ACCMGR", "ACC"),
      403,
      "Only Finance or the quantity surveyor can request an extension",
    );
    check(
      !bg.decision?.startsWith("Invoke"),
      409,
      "Check the guarantee decision",
    );
    data.decision = "Extension requested";
  } else if (action === "REDUCE") {
    check(role(g, "ACCMGR"), 403, "Only Finance can accept a reduction");
    check(
      bg.purpose === "ADVANCE" &&
        bg.valid_to >= day &&
        bg.checked_on &&
        left > 0 &&
        bg.amount_paise > left &&
        b.amountPaise === left &&
        !s.one(
          "SELECT 1 FROM ctr_advances WHERE guarantee_id=? AND state IN ('DRAFT','SUBMITTED') AND deleted_at IS NULL",
          bg.id,
        ),
      409,
      "Cover the advance left",
    );
    data.amount_paise = left;
    data.decision = "Reduction accepted";
  } else if (action === "RETURN") {
    check(role(g, "ACCMGR", "ACC"), 403, "Finance returns the guarantee");
    check(
      bg.purpose === "ADVANCE"
        ? left <= 0
        : portions(g, bg.purpose).every((x) => x.balance <= 0),
      409,
      "The amount it covers is still open",
    );
    data.returned_on = day;
    data.decision = "Returned to the subcontractor";
  } else {
    check(
      bg.purpose === "ADVANCE" && bg.valid_to < day && left > 0,
      409,
      "The guarantee must have expired with an advance left",
    );
    if (action === "INVOKE") {
      check(
        role(g, "QS", "ACCMGR", "ACC") && !bg.decision?.startsWith("Invoke"),
        403,
        "Check the guarantee decision",
      );
      data.decision = "Invoke the guarantee";
    } else {
      const finance = bg.decision === "Invoke the guarantee";
      check(
        (finance && role(g, "ACCMGR")) ||
          (bg.decision === "Invoke pending director" && role(g, "PD")),
        403,
        "Check the guarantee decision",
      );
      check(valid(b.reason), 422, "Give a reason");
      data.decision =
        action === "DECLINE"
          ? "Invocation declined"
          : finance
            ? "Invoke pending director"
            : "Invoke approved";
    }
  }
  s.save(
    bgTable,
    {
      ...data,
      history: JSON.stringify([
        ...JSON.parse(bg.history),
        history(g, action, b.reason),
      ]),
    },
    bg,
  );
  if (action === "CHECK" && bg.purpose === "ADVANCE") sync(g);
  return guarantees(g).find((x) => x.id === bg.id);
}

export function recordPart(d, r) {
  const b = r.body,
    g = scope(d, r.actor, retention, b.workOrderId),
    { o, s, day } = g,
    t = terms(o);
  check(role(g, "PM", "PD"), 403, "Project Manager approval required");
  check(
    ["ISSUED", "APPROVED", "CLOSED"].includes(o.state),
    409,
    "Choose an approved work order",
  );
  const rows = s.all(
    "SELECT * FROM ctr_defect_parts WHERE work_order_id=? AND deleted_at IS NULL",
    o.id,
  );
  if (b.partId) {
    const part = rows.find((l) => l.id === b.partId);
    check(part?.end_on && part.version === b.version, 409, "Record changed");
    check(
      valid(b.reason) &&
        date(b.end) &&
        b.end > part.end_on &&
        b.end <=
          endOfPeriod(part.start_on, part.months + (t.extensionMonths || 0)),
      422,
      "Check the defects extension and reason",
    );
    s.save(
      partsTable,
      {
        end_on: b.end,
        extensions: JSON.stringify([
          ...JSON.parse(part.extensions),
          { ...history(g, "EXTEND", b.reason), from: part.end_on, to: b.end },
        ]),
      },
      part,
    );
  } else {
    const basis = t.defectsFrom || "Completion certificate",
      start = basis === "Client taking over" ? b.takenOver : b.certificate;
    const share = b.shareBp ?? 10000;
    check(
      valid(b.part) &&
        !rows.some((l) => l.part === b.part) &&
        Number.isInteger(share) &&
        share > 0 &&
        rows.reduce((n, x) => n + x.share_bp, 0) + share <= 10000,
      422,
      "Check the handover share",
    );
    check(
      date(start) &&
        start <= day &&
        (!b.takenOver || (date(b.takenOver) && b.takenOver <= day)) &&
        (!b.certificate || (date(b.certificate) && b.certificate <= day)),
      422,
      "Check the handover date",
    );
    check(
      !s.one(
        "SELECT 1 FROM ctr_retention_releases WHERE work_order_id=? AND part_id IS NULL AND deleted_at IS NULL",
        o.id,
      ),
      409,
      "A release already covers this work order",
    );
    const months = t.defectsMonths || 0;
    s.save(partsTable, {
      project_id: o.project_id,
      work_order_id: o.id,
      part: b.part,
      share_bp: share,
      months,
      basis,
      certificate: b.certificate || null,
      taken_over: b.takenOver || null,
      start_on: start,
      end_on: endOfPeriod(start, months),
    });
  }
  const parts = portions(g),
    next = parts
      .map((x) => x.due)
      .filter(Boolean)
      .sort()[0];
  s.save("ctr_work_orders", { retention_due_on: next || null }, o);
  return { parts };
}

export function cover(g, kind, id, amount, until) {
  const bg = id && g.s.find(bgTable, id);
  if (
    !bg ||
    bg.work_order_id !== g.o.id ||
    bg.purpose !== kind ||
    bg.direction !== "RECEIVED" ||
    !until ||
    bg.valid_to < until ||
    bg.valid_to < g.day ||
    bg.returned_on
  )
    return false;
  const table = kind === "ADVANCE" ? "ctr_advances" : "ctr_retention_releases";
  const prior = g.s.one(
    "SELECT coalesce(sum(amount_paise),0) n FROM " +
      table +
      " WHERE guarantee_id=? AND id<>? AND deleted_at IS NULL AND state IN ('APPROVED','SUBMITTED')",
    bg.id,
    g.paper?.id || "",
  ).n;
  return bg.amount_paise >= amount + prior ? bg : null;
}
export function early(g, part, kind, id, amount) {
  if (!part.end || !setting(g, "opt.retention_against_bg")) return false;
  const bg = cover(
    g,
    kind,
    id,
    amount,
    offset(part.end, setting(g, "bg_margin_days")),
  );
  return !!bg?.checked_on;
}
// The bank extended the guarantee of a subcontractor. Accounts holds its letter (ERP-171).
export function extendGuarantee(d, actor, id, validTo, reason) {
  const g = scope(d, actor, advance, null, bgTable, id),
    { s, paper: bg } = g;
  check(!bg.returned_on, 409, "The guarantee was returned");
  check(date(validTo) && validTo > bg.valid_to, 422, "The new last day has to be after the old one");
  s.save(
    bgTable,
    {
      valid_to: validTo,
      ...(bg.decision === "Extension requested" && { decision: null }),
      history: JSON.stringify([...JSON.parse(bg.history), { ...history(g, "EXTENDED", reason), from: bg.valid_to, to: validTo }]),
    },
    bg,
  );
  if (bg.purpose === "ADVANCE") sync(g);
}
