import { can } from "../../platform/authz/index.js";
import {
  companyPaper,
  sendPaper,
} from "../../platform/workflow/companyPapers.js";
import {
  bdPapers,
  chainCards,
  changeKinds,
  optionType,
  setupFlag as flag,
  setupRight as right,
} from "../../../shared/bd.js";
import { bdOptions } from "../../../shared/bdOptions.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { editions } from "../mdm/books.js";
import {
  authorities,
  disciplines,
  readAuthority,
  readDiscipline,
  saveAuthority,
  saveDiscipline,
  states,
} from "../mdm/masters.js";
import { atomic, store } from "../updates/store.js";
import { bdScope, numbered } from "./access.js";
import { chainsOf, coverage } from "./coverage.js";
// The settings of tenders and rate schedules are company policy. An option, a new
// authority and a new discipline change through one paper, BD_OPTION, and count
// from its last yes.
export const tables = ["bd_options", "bd_changes"];
const saved = (s, key) =>
  s.one(
    "SELECT * FROM bd_options WHERE company_id=? AND key=? AND deleted_at IS NULL",
    s.c,
    key,
  );
// The value of an option now: every service of the step reads it here.
export function bdOption(s, key) {
  const option = bdOptions.find((o) => o.key === key);
  check(option, 422, "Choose an option");
  const row = saved(s, key);
  return row ? JSON.parse(row.value) : option.standard;
}
const fits = {
  SWITCH: (v) => typeof v === "boolean",
  DAYS: (v) => Number.isSafeInteger(v) && v >= 1 && v <= 3650,
  PERCENT: (v) => Number.isSafeInteger(v) && v >= 1 && v <= 100,
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byCode = (list) => (s, key) => list(s).find((x) => x.code === key);
// What each kind of change reads, checks and writes. `key` names the record.
const kinds = {
  OPTION: {
    read(s, b) {
      const option = bdOptions.find((o) => o.key === b.key);
      check(option, 422, "Choose an option");
      check(fits[option.unit](b.value), 422, "Check the value");
      return { key: b.key, value: b.value };
    },
    now: (s, key) => bdOption(s, key),
    write: (s, key, value, change) =>
      s.save(
        "bd_options",
        {
          key,
          value: JSON.stringify(value),
          reason: change.reason,
          change_id: change.id,
        },
        saved(s, key),
      ),
  },
  AUTHORITY: {
    read(s, b) {
      const value = readAuthority(s, b.value);
      return { key: value.code, value };
    },
    now(s, key) {
      const r = byCode(authorities)(s, key);
      return r
        ? {
            code: r.code,
            name: r.name,
            kind: r.kind,
            state: r.state,
            note: r.note,
            bookKinds: r.bookKinds,
          }
        : null;
    },
    write: (s, _key, value) => saveAuthority(s, value),
  },
  DISCIPLINE: {
    read(s, b) {
      const value = readDiscipline(s, b.value);
      return { key: value.code, value };
    },
    now(s, key) {
      const r = byCode(disciplines)(s, key);
      return r ? { code: r.code, name: r.name } : null;
    },
    write: (s, _key, value) => saveDiscipline(s, value),
  },
};
export function askChange(deps, a, b, key) {
  const s = bdScope(deps, a, right, flag),
    kind = Object.hasOwn(kinds, b?.kind ?? "") && kinds[b.kind],
    reason = String(b?.reason ?? "").trim();
  check(kind, 422, "Choose what changes");
  check(reason.length >= 5 && reason.length <= 300, 422, "Give a reason");
  const next = kind.read(s, b),
    now = kind.now(s, next.key);
  // The sheet that adds a record must not rename one that is there.
  check(!b.isNew || now === null, 409, "This code is on the list already");
  check(!same(now, next.value), 422, "Nothing changes");
  return atomic(deps.db, () => {
    const waiting = s.one(
      "SELECT reference FROM bd_changes WHERE company_id=? AND kind=? AND record_key=? AND state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL",
      s.c,
      b.kind,
      next.key,
    );
    check(!waiting, 409, "A change of this waits for approval");
    const file = numbered(deps, a, "BDO", key, "bd.option.create"),
      { reference } = file,
      id = s.save("bd_changes", {
        ...file,
        kind: b.kind,
        record_key: next.key,
        old_value: now === null ? null : JSON.stringify(now),
        new_value: JSON.stringify(next.value),
        reason,
        state: "SUBMITTED",
      });
    sendPaper(
      deps,
      a,
      { type: optionType, id, docNo: reference, projectId: file.filed_under },
      key + ":submit",
    );
    return { id, reference, state: "SUBMITTED" };
  });
}
const parsed = (v) => (v === null ? null : JSON.parse(v));
export const resolvers = (deps) => ({
  [optionType]: companyPaper(deps, {
    type: optionType,
    table: "bd_changes",
    canView: (a) =>
      isEnabled(deps.db, flag, deps.config.mode, a.companyId) && can(a, right),
    details(d) {
      const r = store(deps, { companyId: d.company_id }).find(
        "bd_changes",
        d.doc_id,
      );
      return {
        change: [
          changeKinds[r.kind],
          r.record_key,
          parsed(r.old_value),
          parsed(r.new_value),
          r.reason,
        ],
      };
    },
    onApproved(s, r) {
      const kind = kinds[r.kind];
      check(
        same(kind.now(s, r.record_key), parsed(r.old_value)),
        409,
        "The setting changed after this request was made",
      );
      kind.write(s, r.record_key, JSON.parse(r.new_value), r);
    },
  }),
});
// Everything the settings page shows.
export function rateSetup(deps, a) {
  const s = bdScope(deps, a, right, flag),
    changes = s
      .all(
        `SELECT c.*,u.name AS maker FROM bd_changes c JOIN iam_users u ON u.id=c.created_by
         WHERE c.company_id=? AND c.deleted_at IS NULL ORDER BY c.created_at DESC,c.reference DESC LIMIT 100`,
        s.c,
      )
      .map((r) => ({
        id: r.id,
        reference: r.reference,
        kind: r.kind,
        key: r.record_key,
        name:
          r.kind === "OPTION"
            ? bdOptions.find((o) => o.key === r.record_key)?.label
            : JSON.parse(r.new_value).name,
        unit: bdOptions.find((o) => o.key === r.record_key)?.unit ?? null,
        old: parsed(r.old_value),
        new: parsed(r.new_value),
        reason: r.reason,
        state: r.state,
        maker: r.maker,
        project: r.filed_under,
        at: r.created_at,
      })),
    open = s
      .all(
        "SELECT * FROM bd_changes WHERE company_id=? AND state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL",
        s.c,
      )
      .map((r) => ({
        id: r.id,
        reference: r.reference,
        kind: r.kind,
        key: r.record_key,
        value: JSON.parse(r.new_value),
        state: r.state,
      })),
    waiting = (kind, key) =>
      open.find((c) => c.kind === kind && c.key === key) ?? null,
    books = editions(s),
    values = new Map(
      s
        .all(
          "SELECT o.*,u.name AS person FROM bd_options o JOIN iam_users u ON u.id=o.updated_by WHERE o.company_id=? AND o.deleted_at IS NULL",
          s.c,
        )
        .map((r) => [r.key, r]),
    ),
    // The books of an authority or a discipline that a tender can use today.
    inForce = (field, value) =>
      books
        .filter((b) => b[field] === value && b.state === "APPROVED")
        .map((b) => ({
          code: b.code,
          year: b.year_label,
          note: b.source_note,
        })),
    // A new record that waits is on the list, marked.
    fresh = (kind, list) =>
      open
        .filter((c) => c.kind === kind && !list.some((x) => x.code === c.key))
        .map((c) => ({ ...c.value, id: c.id, books: [], waiting: c })),
    publishers = authorities(s).map((x) => ({
      ...x,
      books: inForce("authority_id", x.id),
      waiting: waiting("AUTHORITY", x.code),
    })),
    works = disciplines(s).map((x) => ({
      ...x,
      books: inForce("discipline", x.code),
      waiting: waiting("DISCIPLINE", x.code),
    })),
    { gaps, vacant } = coverage(s);
  return {
    authorities: [...publishers, ...fresh("AUTHORITY", publishers)],
    disciplines: [...works, ...fresh("DISCIPLINE", works)],
    states: states(s),
    options: bdOptions.map((o) => {
      const now = values.get(o.key);
      return {
        ...o,
        value: now ? JSON.parse(now.value) : o.standard,
        waiting: waiting("OPTION", o.key),
        ...(now && {
          changedBy: now.person,
          changedAt: now.updated_at,
          reason: now.reason,
        }),
      };
    }),
    chains: chainsOf(s, chainCards).map((c) => ({
      ...c,
      makers: bdPapers[c.docType].maker,
    })),
    gaps,
    vacant,
    // Who says yes to a change of this page.
    approval: chainsOf(s, [optionType])[0].steps,
    changes,
  };
}
export const routes = [
  ["get", "/bd/settings/rate-schedules", right, (d, a) => rateSetup(d, a)],
  [
    "post",
    "/bd/options/changes",
    right,
    (d, a, r, key) => askChange(d, a, r.body, key),
    202,
  ],
];
