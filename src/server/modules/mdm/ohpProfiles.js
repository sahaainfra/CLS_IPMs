import { can } from "../../platform/authz/index.js";
import {
  companyPaper,
  filedUnder,
  sendPaper,
} from "../../platform/workflow/companyPapers.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  bidTypes,
  clientKinds,
  componentKinds,
  financeTerms,
  ohpEdit,
  ohpFlag,
  ohpView,
  bases,
  taxKinds,
  taxWithPercent,
  treatments,
  workedKinds,
} from "../../../shared/ohp.js";
import {
  authorityKinds,
  profileKinds,
  profileType,
} from "../../../shared/rateSchedules.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { disciplineOf, disciplines, states } from "./masters.js";
import { financePercent, waterfall } from "./ohpMath.js";
// Overheads, contractor's profit and every other percentage of a tender. An
// analysis, an own rate and a costing read the released profile that is in force
// on their day and keep its version; no percentage is written in the program.
const open = ["DRAFT", "SUBMITTED", "RETURNED"],
  released = "state IN ('APPROVED','SUPERSEDED')";
export const ohpEnabled = (deps, companyId) =>
  isEnabled(deps.db, ohpFlag, deps.config.mode, companyId);
export function ohpRight(deps, a, right) {
  check(a?.userId, 401, "Sign in required");
  check(ohpEnabled(deps, a.companyId), 404, "Page unavailable");
  check(can(a, right), 403, "Overhead and profit access denied");
  return store(deps, a);
}
export const linesOf = (s, ids) =>
  s
    .all(
      "SELECT * FROM ra_ohp_lines WHERE company_id=? AND profile_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY profile_id,position",
      s.c,
      JSON.stringify([ids].flat()),
    )
    .map((l) => ({
      profileId: l.profile_id,
      kind: l.kind,
      name: l.name,
      basis: l.basis,
      mode: l.mode,
      pctMilli: l.pct_milli,
      workings: l.workings && JSON.parse(l.workings),
      note: l.note,
    }));
export const taxesOf = (s, id) =>
  s
    .all(
      "SELECT kind,treatment,pct_milli,state_code,note FROM ra_ohp_options WHERE company_id=? AND profile_id=? AND deleted_at IS NULL",
      s.c,
      id,
    )
    .map((r) => ({
      kind: r.kind,
      treatment: r.treatment,
      pctMilli: r.pct_milli,
      state: r.state_code,
      note: r.note,
    }));
const withLines = (s, row) => row && { ...row, lines: linesOf(s, row.id) };
// The version of every profile in force on a day: the last one that began by then.
export const inForce = (s, day) =>
  s.all(
    `SELECT * FROM (SELECT p.*,row_number() OVER (PARTITION BY code ORDER BY effective_from DESC,revision DESC) AS place
       FROM ra_ohp_profiles p WHERE company_id=? AND ${released} AND effective_from<=? AND deleted_at IS NULL) WHERE place=1 ORDER BY code`,
    s.c,
    day,
  );
export const releasedProfile = (s, code, day = today({})) =>
  withLines(s, inForce(s, day).find((p) => p.code === code) ?? null);
// What a profile is for. An empty field stands for every tender.
const facts = [
  ["discipline", "discipline"],
  ["bid_type", "bidType"],
  ["authority_kind", "authorityKind"],
  ["client_kind", "clientKind"],
];
const hasBand = (r) => r.value_from_paise !== null || r.value_to_paise !== null;
function weight(r) {
  const set = facts.map(([k]) => r[k] !== null).concat(hasBand(r));
  // More facts first; with as many facts, the order of the list decides.
  return (
    set.filter(Boolean).length * 100 +
    set.reduce((n, x, i) => n + (x ? 1 << (set.length - i) : 0), 0)
  );
}
const inBand = (r, value) =>
  !hasBand(r) ||
  (value !== null &&
    value >= (r.value_from_paise ?? 0) &&
    (r.value_to_paise === null || value < r.value_to_paise));
// The profile of a tender on a day: of all that fit, the one that names most of
// its facts. Null when none fits.
export function pickProfile(s, tender, day) {
  const fits = inForce(s, day).filter(
    (r) =>
      facts.every(([k, key]) => r[k] === null || r[k] === tender[key]) &&
      inBand(r, tender.valuePaise ?? null),
  );
  return withLines(
    s,
    fits.sort(
      (a, b) => weight(b) - weight(a) || (a.code < b.code ? -1 : 1),
    )[0] ?? null,
  );
}
// The profile of the analyses and estimates of a project, from its contract.
export function projectProfile(s, project, day) {
  const p = s.one(
    `SELECT p.value_paise,c.project_type,c.contract_type FROM proj_projects p LEFT JOIN proj_contracts c ON c.company_id=p.company_id AND c.project_id=p.code AND c.deleted_at IS NULL
     WHERE p.company_id=? AND p.code=? AND p.deleted_at IS NULL`,
    s.c,
    project,
  );
  return (
    p &&
    pickProfile(
      s,
      {
        discipline: disciplineOf(s, p.project_type),
        bidType: p.contract_type,
        valuePaise: p.value_paise,
      },
      day,
    )
  );
}
// What an analysis or a costing keeps of the version it used.
export const keptOf = (p) => ({
  profileId: p.id,
  code: p.code,
  revision: p.revision,
  lines: p.lines.map(({ kind, name, basis, mode, pctMilli }) => ({
    kind,
    name,
    basis,
    mode,
    pctMilli,
  })),
});
const text = (v, most) => valid(v) && v.trim().length <= most;
const listed = (list, v) => v === null || Object.hasOwn(list, v);
const percent = (v) => Number.isSafeInteger(v) && v >= 0 && v <= 100000;
const count = (v, most) => Number.isSafeInteger(v) && v >= 0 && v <= most;
const paise = (v) => v === null || (Number.isSafeInteger(v) && v > 0);
// Checks the lines of a profile and works out those that are not typed.
export function readLines(lines) {
  check(
    Array.isArray(lines) &&
      lines.length > 0 &&
      lines.length <= componentKinds.length &&
      new Set(lines.map((l) => l?.kind)).size === lines.length,
    422,
    "Check the lines of the profile",
  );
  const out = lines.map((l) => {
    const mode = l?.mode ?? "PERCENT",
      worked = mode === "WORKED",
      finance = worked && l.kind === "FINANCE";
    check(
      componentKinds.includes(l?.kind) &&
        (l.name == null || text(l.name, 80)) &&
        Object.hasOwn(bases, l.basis ?? "") &&
        (mode === "PERCENT" || (worked && workedKinds.includes(l.kind))) &&
        (worked || percent(l.pctMilli)) &&
        (!l.note || text(l.note, 200)),
      422,
      "Check the lines of the profile",
    );
    const w = finance ? l.workings : null;
    check(
      !finance ||
        (w &&
          ["interestMilli", "marginMilli", "retentionMilli"].every((k) =>
            percent(w[k]),
          ) &&
          ["marginMonths", "retentionMonths"].every((k) => count(w[k], 240)) &&
          count(w.paymentDays, 730)),
      422,
      "Check the terms of the finance cost",
    );
    const pctMilli = finance ? financePercent(w) : worked ? null : l.pctMilli;
    check(
      pctMilli === null || percent(pctMilli),
      422,
      "Percentages must be between 0 and 100",
    );
    return {
      kind: l.kind,
      name: l.name?.trim() || profileKinds[l.kind],
      basis: l.basis,
      mode,
      pctMilli,
      workings:
        w &&
        Object.fromEntries(Object.keys(financeTerms).map((k) => [k, w[k]])),
      note: l.note?.trim() || null,
    };
  });
  // The head Electricity and water of a worked list holds it already.
  check(
    !out.some((l) => l.kind === "SITE_OVERHEAD" && l.mode === "WORKED") ||
      !out.some((l) => l.kind === "WATER" && l.pctMilli > 0),
    422,
    "Worked site overheads hold electricity and water. Set that line to 0",
  );
  waterfall(10000, out);
  return out;
}
function readTaxes(s, taxes = []) {
  check(
    Array.isArray(taxes) &&
      new Set(taxes.map((x) => x?.kind)).size === taxes.length &&
      taxes.every(
        (x) =>
          Object.hasOwn(taxKinds, x?.kind ?? "") &&
          Object.hasOwn(treatments, x.treatment ?? "") &&
          (x.pctMilli == null ||
            (taxWithPercent.includes(x.kind) && percent(x.pctMilli))) &&
          (!x.state || states(s).some((v) => v.code === x.state)) &&
          (!x.note || text(x.note, 200)),
      ),
    422,
    "Check the taxes of the profile",
  );
  return taxes.map((x) => ({
    kind: x.kind,
    treatment: x.treatment,
    pct_milli: x.pctMilli ?? null,
    state_code: x.state || null,
    note: x.note?.trim() || null,
  }));
}
function readScope(s, b) {
  const x = b.appliesTo ?? {},
    row = {
      discipline: x.discipline || null,
      bid_type: x.bidType || null,
      authority_kind: x.authorityKind || null,
      client_kind: x.clientKind || null,
      value_from_paise: x.valueFromPaise ?? null,
      value_to_paise: x.valueToPaise ?? null,
    };
  check(
    (row.discipline === null ||
      disciplines(s).some((d) => d.code === row.discipline)) &&
      listed(bidTypes, row.bid_type) &&
      listed(authorityKinds, row.authority_kind) &&
      listed(clientKinds, row.client_kind) &&
      paise(row.value_from_paise) &&
      paise(row.value_to_paise) &&
      (row.value_from_paise === null ||
        row.value_to_paise === null ||
        row.value_from_paise < row.value_to_paise),
    422,
    "Check which tenders the profile is for",
  );
  return row;
}
// Two profiles never answer for the same tenders, and a version never begins
// before one that is released already.
function checkPlace(s, row, day) {
  const from = row.effective_from > day ? row.effective_from : day;
  check(
    !s.one(
      `SELECT 1 FROM ra_ohp_profiles WHERE company_id=? AND code=? AND ${released} AND effective_from>? AND deleted_at IS NULL`,
      s.c,
      row.code,
      from,
    ),
    409,
    "A released version starts later. Choose a day after it",
  );
  const low = (r) => r.value_from_paise ?? 0,
    high = (r) => r.value_to_paise ?? Infinity,
    // Those in force on the first day, and those that start later.
    twin = [
      ...inForce(s, from),
      ...s.all(
        "SELECT * FROM ra_ohp_profiles WHERE company_id=? AND state='APPROVED' AND effective_from>? AND deleted_at IS NULL",
        s.c,
        from,
      ),
    ].find(
      (r) =>
        r.code !== row.code &&
        facts.every(([k]) => r[k] === row[k]) &&
        hasBand(r) === hasBand(row) &&
        low(r) < high(row) &&
        low(row) < high(r),
    );
  check(!twin, 409, "Another profile is for the same tenders: " + twin?.code);
}
export function saveProfile(deps, a, b) {
  const s = ohpRight(deps, a, ohpEdit),
    day = today(deps);
  check(
    /^[A-Z]{2,6}-\d{2,4}$/.test(b?.code ?? "") &&
      [b.name, b.usedFor, b.reason].every((v) => text(v, 200)) &&
      (!b.sourceNote || text(b.sourceNote, 200)),
    422,
    "Check the code, the name and the reason of the profile",
  );
  check(!b.effectiveFrom || date(b.effectiveFrom), 422, "Check the first day");
  const scope = readScope(s, b),
    lines = readLines(b.lines),
    taxes = readTaxes(s, b.taxes);
  return atomic(deps.db, () => {
    const versions = s.all(
        "SELECT * FROM ra_ohp_profiles WHERE company_id=? AND code=? ORDER BY revision DESC",
        s.c,
        b.code,
      ),
      old = b.id ? versions.find((v) => v.id === b.id && !v.deleted_at) : null;
    if (b.id) {
      check(old, 404, "Profile unavailable");
      check(
        ["DRAFT", "RETURNED"].includes(old.state),
        409,
        "A released version is never changed. Make a new version",
      );
      check(old.version === b.version, 409, "Record changed");
    } else
      check(
        !versions.some((v) => open.includes(v.state) && !v.deleted_at),
        409,
        "A version of this profile is open",
      );
    const row = {
      code: b.code,
      revision: old?.revision ?? (versions[0]?.revision ?? 0) + 1,
      name: b.name.trim(),
      used_for: b.usedFor.trim(),
      reason: b.reason.trim(),
      source_note: b.sourceNote?.trim() || null,
      filed_under: old?.filed_under ?? filedUnder(s),
      state: old?.state ?? "DRAFT",
      effective_from: b.effectiveFrom || day,
      ...scope,
    };
    checkPlace(s, row, day);
    const id = s.save("ra_ohp_profiles", row, old);
    for (const table of old ? ["ra_ohp_lines", "ra_ohp_options"] : [])
      for (const l of s.all(
        `SELECT * FROM ${table} WHERE company_id=? AND profile_id=? AND deleted_at IS NULL`,
        s.c,
        id,
      ))
        s.save(table, { deleted_at: instant(deps) }, l);
    lines.forEach((l, i) =>
      s.save("ra_ohp_lines", {
        profile_id: id,
        position: i + 1,
        kind: l.kind,
        name: l.name,
        basis: l.basis,
        mode: l.mode,
        pct_milli: l.pctMilli,
        workings: l.workings && JSON.stringify(l.workings),
        note: l.note,
      }),
    );
    for (const x of taxes) s.save("ra_ohp_options", { profile_id: id, ...x });
    return { id };
  });
}
export function submitProfile(deps, a, id, key) {
  const s = ohpRight(deps, a, ohpEdit),
    row = s.find("ra_ohp_profiles", id);
  check(row, 404, "Profile unavailable");
  check(
    ["DRAFT", "RETURNED"].includes(row.state),
    409,
    "This version was sent already",
  );
  return atomic(deps.db, () => {
    checkPlace(s, row, today(deps));
    if (row.state === "RETURNED") {
      const flow = workflow(deps),
        { instanceId } = flow.protocol(a, { docType: profileType, docId: id });
      return flow.transition(a, instanceId, "resubmit", {}, key);
    }
    return sendPaper(
      deps,
      a,
      {
        type: profileType,
        id,
        docNo: row.code + " v" + row.revision,
        projectId: row.filed_under,
      },
      key,
    );
  });
}
export const profileResolver = (deps) =>
  companyPaper(deps, {
    type: profileType,
    table: "ra_ohp_profiles",
    canView: (a) => ohpEnabled(deps, a.companyId) && can(a, ohpView),
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        r = s.find("ra_ohp_profiles", d.doc_id);
      return {
        profile: [
          r.code,
          r.revision,
          r.name,
          r.used_for,
          r.reason,
          r.effective_from,
          ...facts.map(([k]) => r[k]),
          r.value_from_paise,
          r.value_to_paise,
        ],
        lines: linesOf(s, r.id).map((l) => [
          l.kind,
          l.name,
          l.basis,
          l.mode,
          l.pctMilli,
          l.workings,
          l.note,
        ]),
        taxes: taxesOf(s, r.id).map(Object.values),
      };
    },
    // A version counts from its first day, and never from a day before its last yes.
    onApproved(s, row) {
      const day = today(deps),
        from = row.effective_from > day ? row.effective_from : day;
      checkPlace(s, row, day);
      if (from === day)
        for (const old of s.all(
          "SELECT * FROM ra_ohp_profiles WHERE company_id=? AND code=? AND state='APPROVED' AND id<>? AND deleted_at IS NULL",
          s.c,
          row.code,
          row.id,
        ))
          s.save("ra_ohp_profiles", { state: "SUPERSEDED" }, old);
      return { released_on: day, effective_from: from };
    },
  });
