// The measurement book of the client. The Quantity Surveyor measures, also on a
// phone without signal; the Site Engineer and the Billing Manager check and
// approve online. Only an approved entry can go in a bill. siteBook.js fills it from
// the site measurements, bookPages.js reads it, clientChecks.js keeps what the staff of
// the client measured again.
import {
  homeView,
  measureCreate,
  measureFlag as flag,
  measurePath,
  measureType,
  measureView,
} from "../../../shared/bill.js";
import { check } from "../eng/validators.js";
import { paperResolver, sendForApproval } from "../engg/papers.js";
import { outsideKind } from "../proj/outsideBoq.js";
import { own } from "../proj/provision.js";
import { atomic } from "../updates/store.js";
import { siteSource } from "../../../shared/billBook.js";
import { deviationFlag } from "../../../shared/billDeviation.js";
import { raiseAlerts } from "./deviations.js";
import { tell } from "./events.js";
import { partOfLine } from "./types/boq/items.js";
import {
  billScope,
  contractOf,
  flagOn,
  dayOf,
  listOf,
  nextNumber,
  online,
  recordScope,
  textOf,
  whole,
} from "./service.js";
import { nameDrawings } from "./siteBook.js";
const table = "bill_mb_entries";
// Number, length, breadth and depth in thousandths; a side that is not given
// does not count.
export function quantityOf(b) {
  if (b.template !== "DIM") return b.quantityMilli;
  const sides = [b.numberMilli, b.lengthMilli, b.breadthMilli, b.depthMilli].filter(
    (v) => v != null,
  );
  check(
    sides.length > 1 && sides.every((v) => whole(v, 1, 1e12)),
    422,
    "Check the dimensions",
  );
  const product = sides.reduce((n, v) => n * BigInt(v), 1n),
    unit = 1000n ** BigInt(sides.length - 1);
  return Number((product * 2n + unit) / (2n * unit));
}
// What the entry measures: an item of the approved BOQ, with its rate, or a
// payment stage. A rate that the phone sends is not read.
function subject(g, b) {
  // Extra work is measured under its own number. Its rate is the one that the client
  // approved, or ours until then; the bill holds it back (ERP-137).
  if (b.extraItemId) {
    const extra = own(g, "bill_extra_items", b.extraItemId);
    check(extra.kind !== "CHANGE_OF_SCOPE" && ["WITH_CLIENT", "APPROVED"].includes(extra.state), 422, "Choose an extra item that is with the client or approved");
    return {
      stage_id: null,
      boq_line_id: null,
      extra_item_id: extra.id,
      part_id: extra.part_id,
      item_code: extra.reference,
      description: extra.description,
      unit: extra.unit,
      rate_paise: extra.approved_rate_paise ?? extra.rate_paise,
      wbs_code: extra.wbs_code,
    };
  }
  if (b.stageId) {
    const stage = own(g, "proj_payment_stages", b.stageId);
    return {
      stage_id: stage.id,
      boq_line_id: null,
      item_code: stage.code,
      description: stage.name,
      unit: "%",
      rate_paise: null,
      wbs_code: stage.wbs || null,
    };
  }
  const line = own(g, "proj_boq_lines", b.boqLineId),
    version = g.s.find("proj_records", line.record_id),
    wbs = g.s.find("proj_wbs", line.wbs_id);
  check(
    version?.state === "APPROVED" && version.kind !== outsideKind,
    422,
    "Choose an item of the approved BOQ",
  );
  return {
    stage_id: null,
    boq_line_id: line.id,
    // The part of the contract that the item belongs to (ERP-147).
    part_id: partOfLine(g, line.id),
    item_code: line.item_code ?? wbs?.code ?? null,
    description: line.item_title ?? wbs?.name ?? "",
    unit: line.unit,
    rate_paise: line.rate_paise,
    wbs_code: line.wbs_code ?? wbs?.code ?? null,
  };
}
export const shown = (r) => ({
  id: r.id,
  reference: r.reference,
  version: r.version,
  state: r.state,
  itemCode: r.item_code,
  description: r.description,
  unit: r.unit,
  place: r.place,
  measuredOn: r.measured_on,
  template: r.template,
  numberMilli: r.number_milli,
  lengthMilli: r.length_milli,
  breadthMilli: r.breadth_milli,
  depthMilli: r.depth_milli,
  quantityMilli: r.quantity_milli,
  updatedAt: r.updated_at,
  updatedBy: r.updated_by,
});
// An entry from the site keeps the quantity, the place and the item of its rows. Only
// where it stands in the paper book is written here.
function placeInBook(g, row, b) {
  check(
    b.quantityMilli === undefined || b.quantityMilli === row.quantity_milli,
    422,
    "The quantity comes from the site measurements",
  );
  return atomic(g.deps.db, () => {
    g.s.save(table, bookFields(b), row);
    return shown(g.s.find(table, row.id));
  });
}
const bookFields = (b) => ({
  book: textOf(b.book, "Check the book", { most: 40 }),
  page_no: whole(b.pageNo, 1, 100000) ? b.pageNo : null,
  line_no: whole(b.lineNo, 1, 100000) ? b.lineNo : null,
});
export function saveEntry(deps, r, key) {
  const { actor, body: b = {}, params } = r,
    old = params?.id
      ? recordScope(deps, actor, table, params.id, measureCreate, flag)
      : null,
    g = old ?? billScope(deps, actor, b.projectId, measureCreate, flag),
    row = old?.row;
  if (row) {
    // The phone kept an older version meanwhile: both go back, and the person
    // chooses. An approved entry never changes from a phone.
    if (b.version !== row.version)
      throw Object.assign(Error("The entry changed on the server meanwhile"), {
        status: 409,
        iamDetails: {
          server: shown(row),
          yours: { ...b, id: row.id, quantityMilli: quantityOf(b) },
          conflict: { current: shown(row), sent: b },
        },
      });
    check(row.state === "DRAFT", 409, "Only a draft can change");
    check(row.created_by === actor.userId, 403, "Only its maker changes a draft");
    if (row.source_type === siteSource) return placeInBook(g, row, b);
  }
  const contract = contractOf(g),
    template = b.template ?? "QTY",
    quantity = quantityOf(b);
  check(["QTY", "DIM"].includes(template), 422, "Choose how it is measured");
  check(whole(quantity, 1, 1e15), 422, "Enter a quantity");
  const what = subject(g, b),
    dims = template === "DIM";
  check(!what.stage_id || quantity <= 100000, 422, "A stage is done up to 100 %");
  if (what.stage_id) {
    // Only what is achieved gets a record, and once.
    const { achieved_bp: done } = g.s.find("proj_payment_stages", what.stage_id),
      { n } = g.s.one(
        "SELECT coalesce(sum(quantity_milli),0) n FROM bill_mb_entries WHERE company_id=? AND stage_id=? AND id<>? AND state<>'WITHDRAWN' AND deleted_at IS NULL",
        g.s.c,
        what.stage_id,
        row?.id ?? "",
      );
    check(!n || n + quantity <= done * 10, 409, "This stage has its record already");
    check(quantity <= done * 10, 422, "Only what is achieved is recorded");
  }
  return atomic(deps.db, () => {
    const fields = {
      ...what,
      place: textOf(b.place, "Check the place"),
      measured_on: dayOf(b.measuredOn, "Check the day", {
        needed: true,
        latest: g.day,
      }),
      template,
      number_milli: dims ? (b.numberMilli ?? null) : null,
      length_milli: dims ? (b.lengthMilli ?? null) : null,
      breadth_milli: dims ? (b.breadthMilli ?? null) : null,
      depth_milli: dims ? (b.depthMilli ?? null) : null,
      quantity_milli: quantity,
      ...bookFields(b),
      drawing_ref: textOf(b.drawingRef, "Check the drawing", { most: 80 }),
      photo_ids_json: JSON.stringify(photosOf(g, b.photoIds)),
      captured_at: textOf(b.capturedAt, "Check the time", { most: 40 }),
    };
    const id = g.s.save(
      table,
      row
        ? fields
        : {
            project_id: g.projectId,
            contract_id: contract.id,
            reference: nextNumber(g, "BILL_MB", key),
            ...fields,
          },
      row,
    );
    // The drawings in force for this work come by themselves.
    if (what.wbs_code)
      nameDrawings(g, id, { wbsCode: what.wbs_code, locationId: fields.place ?? undefined });
    return shown(g.s.find(table, id));
  });
}
// Photos keep their time and place in the file service; here only their ids.
export function photosOf(g, ids) {
  return listOf(ids, "Check the photos", 20).map((id) => {
    const f = g.s.find("core_files", String(id ?? ""));
    check(f?.project_id === g.projectId, 422, "Check the photos");
    return f.id;
  });
}
export function submitEntry(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(
    deps,
    r.actor,
    table,
    r.params.id,
    measureCreate,
    flag,
  );
  check(row.state === "DRAFT", 409, "Only a draft can be sent");
  check(row.created_by === r.actor.userId, 403, "Only the maker can submit");
  return atomic(deps.db, () => {
    g.s.save(table, { state: "SUBMITTED", sent_back: null }, row);
    sendForApproval(
      g,
      { type: measureType, id: row.id, number: row.reference },
      key,
    );
    return shown(g.s.find(table, row.id));
  });
}
export const measureResolver = (deps) =>
  paperResolver(deps, {
    type: measureType,
    table,
    right: measureView,
    flag,
    waiting: "SUBMITTED",
    link: (x) => measurePath + "?id=" + x.doc_id,
    approved(g, row) {
      g.s.save(table, { state: "APPROVED" }, row);
      tell(g, "mb.approved", {
        docId: row.id,
        docNo: row.reference,
        quantityMilli: row.quantity_milli,
      });
      // It may bring its item to the deviation limit (ERP-137).
      if (!row.stage_id && !row.extra_item_id && flagOn(deps, g.actor, deviationFlag))
        raiseAlerts(billScope(deps, g.actor, g.projectId, homeView, deviationFlag), row.boq_line_id ?? row.item_code);
    },
    returned: (g, row, remark) =>
      g.s.save(table, { state: "DRAFT", sent_back: remark }, row),
    send: submitEntry,
  });
export const routes = [
  ["post", "/bill/mb-entries", measureCreate, saveEntry, 201],
  ["put", "/bill/mb-entries/:id", measureCreate, saveEntry],
  ["post", "/bill/mb-entries/:id/submit", measureCreate, submitEntry],
];
