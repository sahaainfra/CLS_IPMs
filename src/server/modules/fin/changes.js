import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { issueNumber } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { atomic, instant, store } from "../updates/store.js";
import {
  changeStates,
  changeType,
  coaView,
  kindLabels,
} from "../../../shared/finance.js";
import { kinds } from "./kinds.js";
import { finScope } from "./access.js";
import { effectOf } from "./effect.js";
import { checkStart, stamps } from "./revisions.js";
// A finance master is never saved directly. A change request holds the old and
// the new values of one or more records and goes through FIN_MASTER.
const flag = "ff.mdm.p0605";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const apply = (s, i, values) => {
  const spec = kinds[i.kind];
  check(
    same(spec.read(s, i.key) || null, i.before),
    409,
    kindLabels[i.kind] + " " + i.key + " changed after this request was made",
  );
  spec.write(s, i.key, values);
};
// Runs the writes, so that every rule is checked, and takes them back.
export function trial(deps, run) {
  deps.db.exec("SAVEPOINT fin_trial");
  try {
    return run();
  } finally {
    deps.db.exec("ROLLBACK TO fin_trial; RELEASE fin_trial");
  }
}
// A correction keeps what the request already holds and is not entered again,
// such as a closed bank number.
function prepare(deps, s, a, items, held = []) {
  check(
    Array.isArray(items) && items.length > 0 && items.length <= 400,
    422,
    "Add what changes",
  );
  return trial(deps, () =>
    items.map((i) => {
      const spec = i && Object.hasOwn(kinds, i.kind ?? "") && kinds[i.kind];
      check(
        spec && valid(i.key) && i.values && typeof i.values === "object",
        422,
        "Choose the record and its new values",
      );
      check(
        isEnabled(deps.db, spec.flag, deps.config.mode, a.companyId),
        404,
        "Page unavailable",
      );
      check(can(a, spec.right), 403, "You cannot propose this change");
      spec.allowed?.(s, a, i.key);
      const before = spec.read(s, i.key) || null,
        given = spec.prepare ? spec.prepare(i.values, deps) : i.values;
      const item = { kind: i.kind, key: i.key, before };
      const kept = held.find((h) => h.kind === i.kind && h.key === i.key);
      apply(s, item, { ...before, ...kept?.after, ...given });
      item.after = spec.read(s, i.key);
      check(!same(before, item.after), 422, "Nothing changes in " + i.key);
      return item;
    }),
  );
}
// A record without revisions changes on the approval, never on a later day.
function startOf(deps, s, day, items) {
  check(
    !day || !items.some((i) => kinds[i.kind].undated),
    422,
    "This change counts from its approval",
  );
  return checkStart(deps, s, day, items);
}
const itemRows = (s, id) =>
  s.all(
    "SELECT * FROM fin_change_items WHERE company_id=? AND change_id=? AND deleted_at IS NULL ORDER BY position",
    s.c,
    id,
  );
const readItem = (r) => ({
  kind: r.kind,
  key: r.record_key,
  before: JSON.parse(r.old_values ?? "null"),
  after: JSON.parse(r.new_values ?? "null"),
});
function saveItems(s, id, items) {
  for (const [position, i] of items.entries())
    s.save("fin_change_items", {
      change_id: id,
      position,
      kind: i.kind,
      action: i.before ? "UPDATE" : "CREATE",
      record_key: i.key,
      old_values: i.before && JSON.stringify(i.before),
      new_values: JSON.stringify(i.after),
    });
}
const titleOf = (items) =>
  items
    .map(
      (i) =>
        (i.before ? "Change " : "New ") +
        kindLabels[i.kind].toLowerCase() +
        " " +
        i.key,
    )
    .slice(0, 3)
    .join(", ") +
  (items.length > 3 ? " and " + (items.length - 3) + " more" : "");
export function createChange(deps, a, b, key) {
  const s = finScope(deps, a, "fin.change.create", flag);
  check(valid(b?.reason), 422, "Give the reason");
  return atomic(deps.db, () => {
    const items = prepare(deps, s, a, b.items);
    // The approval is filed under one project. The change is for the company.
    const filed = s.one(
      "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL AND code=COALESCE(?,code) ORDER BY code LIMIT 1",
      s.c,
      b.projectId ?? null,
    );
    check(
      filed && can(a, "fin.change.create", { projectId: filed.code }),
      403,
      "Project access denied",
    );
    const reference = issueNumber(deps.db, {
      companyId: s.c,
      projectId: filed.code,
      actor: a,
      series: "FMC",
      requestKey: key,
      at: new Date(instant(deps)),
    });
    const id = s.save("fin_changes", {
      reference,
      title: valid(b.title) ? b.title.trim().slice(0, 200) : titleOf(items),
      reason: b.reason.trim(),
      effective_from: startOf(deps, s, b.effectiveFrom, items),
      filed_under: filed.code,
      state: "SUBMITTED",
    });
    saveItems(s, id, items);
    workflow(deps).submit(
      a,
      {
        docType: changeType,
        docId: id,
        docNo: reference,
        projectId: filed.code,
        amount: 0,
      },
      key + ":submit",
    );
    return readChange(deps, a, id);
  });
}
function own(s, a, id) {
  const r = s.find("fin_changes", String(id));
  check(r, 404, "Change request not found");
  check(r.created_by === a.userId, 403, "Only the maker can do this");
  return r;
}
const instanceOf = (deps, a, id) =>
  workflow(deps).protocol(a, { docType: changeType, docId: id }).instanceId;
export function resubmitChange(deps, a, id, b, key) {
  const s = finScope(deps, a, "fin.change.create", flag);
  return atomic(deps.db, () => {
    const r = own(s, a, id);
    check(r.state === "RETURNED", 409, "Only a change sent back can be sent");
    if (b?.items) {
      const rows = itemRows(s, id),
        items = prepare(deps, s, a, b.items, rows.map(readItem));
      for (const old of rows)
        s.save("fin_change_items", { deleted_at: instant(deps) }, old);
      saveItems(s, id, items);
    }
    const edited = {};
    if (b?.reason !== undefined) {
      check(valid(b.reason), 422, "Give the reason");
      edited.reason = b.reason.trim();
    }
    if (b?.effectiveFrom !== undefined)
      edited.effective_from = startOf(
        deps,
        s,
        b.effectiveFrom,
        itemRows(s, id).map(readItem),
      );
    if (Object.keys(edited).length) s.save("fin_changes", edited, r);
    workflow(deps).transition(
      a,
      instanceOf(deps, a, id),
      "resubmit",
      {},
      key + ":resubmit",
    );
    return readChange(deps, a, id);
  });
}
export function withdrawChange(deps, a, id, b, key) {
  const s = finScope(deps, a, "fin.change.create", flag);
  check(valid(b?.reason), 422, "Give the reason");
  return atomic(deps.db, () => {
    const r = own(s, a, id);
    s.save("fin_changes", { withdraw_reason: b.reason.trim() }, r);
    workflow(deps).transition(
      a,
      instanceOf(deps, a, id),
      "withdraw",
      {},
      key + ":withdraw",
    );
    return readChange(deps, a, id);
  });
}
// Old and new value of every field. A closed bank number is never shown.
export const differences = (i) =>
  Object.keys({ ...i.before, ...i.after })
    .filter(
      (k) =>
        !kinds[i.kind].hidden?.includes(k) && !same(i.before?.[k], i.after[k]),
    )
    .map((field) => ({
      field,
      old: i.before?.[field] ?? null,
      new: i.after[field] ?? null,
    }));
const shown = (kind, values) =>
  values &&
  Object.fromEntries(
    Object.entries(values).filter(([k]) => !kinds[kind].hidden?.includes(k)),
  );
const summary = (s, r) => {
  const items = itemRows(s, r.id).map(readItem);
  return {
    id: r.id,
    reference: r.reference,
    title: r.title,
    reason: r.reason,
    withdrawReason: r.withdraw_reason,
    effectiveFrom: r.effective_from,
    state: r.state,
    label: changeStates[r.state],
    maker: s.person(r.created_by)?.name,
    own: r.created_by === s.me,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    version: r.version,
    items: items.map((i) => ({
      kind: i.kind,
      label: kindLabels[i.kind],
      key: i.key,
      action: i.before ? "UPDATE" : "CREATE",
      values: shown(i.kind, i.after),
      changes: differences(i),
    })),
  };
};
export function readChange(deps, a, id) {
  const s = finScope(deps, a, coaView, flag),
    r = s.find("fin_changes", String(id));
  check(r, 404, "Change request not found");
  return {
    ...summary(s, r),
    effect: effectOf(s, a, itemRows(s, r.id).map(readItem)),
    protocol: workflow(deps).protocol(a, { docType: changeType, docId: r.id }),
  };
}
export function listChanges(deps, a, q = {}) {
  const s = finScope(deps, a, coaView, flag);
  check(
    (!q.state || Object.hasOwn(changeStates, q.state)) &&
      (!q.kind || Object.hasOwn(kinds, q.kind)) &&
      (q.key === undefined || valid(q.key)),
    422,
    "Check the filter",
  );
  return {
    rows: s
      .all(
        `SELECT * FROM fin_changes c WHERE company_id=? AND deleted_at IS NULL AND (? IS NULL OR state=?)
 AND ((? IS NULL AND ? IS NULL) OR EXISTS(SELECT 1 FROM fin_change_items i WHERE i.change_id=c.id AND i.deleted_at IS NULL
 AND i.kind=COALESCE(?,i.kind) AND (? IS NULL OR i.record_key=? OR (i.kind='EXCHANGE_RATE' AND substr(i.record_key,1,4)=?||' ')))) ORDER BY created_at DESC,reference DESC`,
        s.c,
        q.state ?? null,
        q.state ?? null,
        q.kind ?? null,
        q.key ?? null,
        q.kind ?? null,
        q.key ?? null,
        q.key ?? null,
        q.key ?? null,
      )
      .map((r) => summary(s, r)),
  };
}
// Records that wait in an open change request, by kind.
export const waitingItems = (s, kind) =>
  s
    .all(
      `SELECT i.*,c.reference,c.id AS change,c.state AS stage FROM fin_change_items i JOIN fin_changes c ON c.id=i.change_id
 WHERE i.company_id=? AND i.kind=? AND c.state IN ('SUBMITTED','RETURNED') AND i.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY i.record_key`,
      s.c,
      kind,
    )
    .map((r) => ({
      ...readItem(r),
      reference: r.reference,
      changeId: r.change,
      returned: r.stage === "RETURNED",
    }));
export const withFinance = (deps) => ({
  ...deps,
  workflowResolvers: {
    ...deps.workflowResolvers,
    [changeType]: {
      chain: "FIN_MASTER",
      companyWide: true,
      withdrawReturned: true,
      canView: (a, id) =>
        isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
        can(a, coaView) &&
        !!store(deps, a).find("fin_changes", id),
      details(d) {
        const s = store(deps, { companyId: d.company_id }),
          r = s.find("fin_changes", d.doc_id);
        return {
          change: [
            r.title,
            r.reason,
            itemRows(s, r.id)
              .map(readItem)
              .flatMap((i) =>
                differences(i).map((x) => [i.key, x.field, x.old, x.new]),
              ),
          ],
        };
      },
      onDecision(a, d) {
        const s = store(deps, a),
          r = s.find("fin_changes", d.doc_id);
        check(
          d.status !== "WITHDRAWN" || r.withdraw_reason,
          422,
          "Give the reason",
        );
        let dated = {};
        if (d.status === "APPROVED") {
          const rows = itemRows(s, r.id),
            items = rows.map(readItem),
            marks = stamps(deps, s, r, items);
          for (const i of items) apply(s, i, i.after);
          for (const [n, old] of rows.entries())
            s.save("fin_change_items", marks.items[n], old);
          dated = marks.change;
        }
        if (r.state !== d.status)
          s.save("fin_changes", { ...dated, state: d.status }, r);
      },
    },
  },
});
