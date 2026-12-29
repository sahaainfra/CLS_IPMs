import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  normKinds,
  ohpBooks,
  ohpEdit,
  ohpNorms,
  ohpView as view,
} from "../../../shared/ohp.js";
import { profileKinds, profileType } from "../../../shared/rateSchedules.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { breakdown } from "../est/analysis.js";
import { overheadHeads } from "../fin/service.js";
import { authorities, disciplines, states } from "../mdm/masters.js";
import { onDirect, waterfall, withChanges } from "../mdm/ohpMath.js";
import {
  inForce,
  keptOf,
  linesOf,
  ohpRight,
  pickProfile,
  readLines,
  saveProfile,
  submitProfile,
  taxesOf,
} from "../mdm/ohpProfiles.js";
import { instant, today } from "../updates/store.js";
import { bdOption } from "./options.js";
import { chainsOf } from "./coverage.js";
// The pages of overheads and contractor's profit: the profiles, the figures of the
// books that stand beside them, and which open costing keeps an older version. The
// versions and their approval are in mdm/ohpProfiles.js, where analyses read them.
export const tables = ["bd_ohp_norms", "bd_ohp_book_years"];
export const resolvers = () => ({});
const open = ["DRAFT", "SUBMITTED", "RETURNED"],
  hundred = 10000;
// A version that is approved is in force, starts later, or has a later one after it.
const statusOf = (r, forced, day) =>
  !["APPROVED", "SUPERSEDED"].includes(r.state)
    ? r.state
    : forced.has(r.id)
      ? "RELEASED"
      : r.effective_from > day
        ? "LATER"
        : "SUPERSEDED";
const shown = (s, r, forced, day, names) => ({
  id: r.id,
  code: r.code,
  revision: r.revision,
  version: r.version,
  name: r.name,
  usedFor: r.used_for,
  reason: r.reason,
  source: r.source_note,
  status: statusOf(r, forced, day),
  effectiveFrom: r.effective_from,
  releasedOn: r.released_on,
  project: r.filed_under,
  appliesTo: {
    discipline: r.discipline,
    disciplineName: names.get(r.discipline) ?? null,
    bidType: r.bid_type,
    authorityKind: r.authority_kind,
    clientKind: r.client_kind,
    valueFromPaise: r.value_from_paise,
    valueToPaise: r.value_to_paise,
  },
});
const context = (s, day) => ({
  day,
  forced: new Set(inForce(s, day).map((r) => r.id)),
  names: new Map(disciplines(s).map((d) => [d.code, d.name])),
});
const size = 50;
export function profiles(deps, a, q = {}) {
  const s = ohpRight(deps, a, view),
    page = Number(q.page ?? 1);
  check(Number.isSafeInteger(page) && page > 0, 422, "Check the page");
  const { day, forced, names } = context(s, today(deps)),
    where = `FROM ra_ohp_profiles WHERE company_id=? AND deleted_at IS NULL AND (?='1' OR state IN ('DRAFT','SUBMITTED','RETURNED')
      OR id IN (SELECT value FROM json_each(?)) OR (state='APPROVED' AND effective_from>?))`,
    values = [
      s.c,
      q.older === "1" ? "1" : "",
      JSON.stringify([...forced]),
      day,
    ],
    list = s.all(
      `SELECT * ${where} ORDER BY code,revision DESC LIMIT ? OFFSET ?`,
      ...values,
      size,
      (page - 1) * size,
    ),
    lines = Map.groupBy(
      linesOf(
        s,
        list.map((r) => r.id),
      ),
      (l) => l.profileId,
    );
  return {
    day,
    page,
    size,
    total: s.one(`SELECT count(*) n ${where}`, ...values).n,
    canEdit: can(a, ohpEdit),
    rows: list.map((r) => {
      const own = lines.get(r.id) ?? [];
      return {
        ...shown(s, r, forced, day, names),
        onDirectMilli: onDirect(own),
        // Part of the cost is worked out in each tender and is not in the total.
        worked: own.some((l) => l.pctMilli === null),
      };
    }),
  };
}
const normRows = (s) => {
  const publishers = new Map(authorities(s).map((x) => [x.id, x]));
  return s
    .all(
      `SELECT n.id,n.book_id,n.kind,n.pct_milli,n.page_no,n.note,b.code,b.year_label,b.discipline,b.authority_id,b.state,u.name AS person
       FROM bd_ohp_norms n JOIN ra_sor_books b ON b.id=n.book_id JOIN iam_users u ON u.id=n.updated_by
       WHERE n.company_id=? AND n.deleted_at IS NULL ORDER BY b.code,b.year_label DESC,n.kind`,
      s.c,
    )
    .map((n) => ({
      id: n.id,
      bookId: n.book_id,
      book: n.code + " " + n.year_label,
      discipline: n.discipline,
      authority: publishers.get(n.authority_id)?.name ?? null,
      authorityKind: publishers.get(n.authority_id)?.kind ?? null,
      inForce: n.state === "APPROVED",
      kind: n.kind,
      name: profileKinds[n.kind],
      pctMilli: n.pct_milli,
      page: n.page_no,
      note: n.note,
      by: n.person,
    }));
};
const books = (s) =>
  s.all(
    "SELECT id,code,year_label AS year FROM ra_sor_books WHERE company_id=? AND company_wide=1 AND state IN ('APPROVED','SUPERSEDED') AND deleted_at IS NULL ORDER BY code,effective_from DESC",
    s.c,
  );
export function norms(deps, a) {
  const s = ohpRight(deps, a, view),
    canEdit = can(a, ohpNorms);
  return {
    rows: normRows(s),
    canEdit,
    ...(canEdit && {
      books: books(s),
      kinds: normKinds.map((kind) => ({ kind, name: profileKinds[kind] })),
    }),
  };
}
export function saveNorm(deps, a, b) {
  const s = ohpRight(deps, a, ohpNorms),
    book = books(s).find((x) => x.id === b?.bookId);
  check(
    book &&
      normKinds.includes(b.kind) &&
      (b.remove === true ||
        (Number.isSafeInteger(b.pctMilli) &&
          b.pctMilli >= 0 &&
          b.pctMilli <= 100000 &&
          valid(b.page) &&
          b.page.length <= 40 &&
          (!b.note || valid(b.note)))),
    422,
    "Check the book, the percentage and the page",
  );
  const old = s.one(
    "SELECT * FROM bd_ohp_norms WHERE company_id=? AND book_id=? AND kind=? AND deleted_at IS NULL",
    s.c,
    b.bookId,
    b.kind,
  );
  check(!b.remove || old, 404, "Figure unavailable");
  return {
    id: s.save(
      "bd_ohp_norms",
      b.remove
        ? { deleted_at: instant(deps) }
        : {
            book_id: b.bookId,
            kind: b.kind,
            pct_milli: b.pctMilli,
            page_no: b.page.trim(),
            note: b.note?.trim() || null,
          },
      old,
    ),
  };
}
// The last closed year, its figures and the head office percentage they give. It
// is a suggestion with its figures: nothing puts it into a profile by itself.
function suggestion(s, a, day) {
  if (!bdOption(s, "bd.ohp.ho_from_books")) return { on: false };
  const year = s.one(
      "SELECT year_code AS code FROM core_financial_years WHERE company_id=? AND ends_on<? AND deleted_at IS NULL ORDER BY ends_on DESC LIMIT 1",
      s.c,
      day,
    ),
    r =
      year &&
      s.one(
        `SELECT y.*,u.name AS person FROM bd_ohp_book_years y JOIN iam_users u ON u.id=y.updated_by
         WHERE y.company_id=? AND y.year_code=? AND y.deleted_at IS NULL`,
        s.c,
        year.code,
      );
  return {
    on: true,
    year: year?.code ?? null,
    canEdit: !!year && can(a, ohpBooks),
    figures: r
      ? {
          headOfficePaise: r.head_office_paise,
          tenderingPaise: r.tendering_paise,
          turnoverPaise: r.turnover_paise,
          source: r.source_note,
          by: r.person,
          at: r.updated_at,
        }
      : null,
    pctMilli: r
      ? Math.round(
          ((r.head_office_paise + r.tendering_paise) / r.turnover_paise) *
            100000,
        )
      : null,
  };
}
export const hoSuggestion = (deps, a) =>
  suggestion(ohpRight(deps, a, view), a, today(deps));
export function saveBookYear(deps, a, b) {
  const s = ohpRight(deps, a, ohpBooks),
    amount = (v) => Number.isSafeInteger(v) && v >= 0;
  check(
    s.one(
      "SELECT 1 FROM core_financial_years WHERE company_id=? AND year_code=? AND ends_on<? AND deleted_at IS NULL",
      s.c,
      String(b?.year ?? ""),
      today(deps),
    ),
    422,
    "Choose a year that is over",
  );
  check(
    amount(b.headOfficePaise) &&
      amount(b.tenderingPaise) &&
      amount(b.turnoverPaise) &&
      b.turnoverPaise > b.headOfficePaise + b.tenderingPaise &&
      valid(b.source),
    422,
    "Check the amounts and say where they come from",
  );
  return {
    id: s.save(
      "bd_ohp_book_years",
      {
        year_code: b.year,
        head_office_paise: b.headOfficePaise,
        tendering_paise: b.tenderingPaise,
        turnover_paise: b.turnoverPaise,
        source_note: b.source.trim(),
      },
      s.one(
        "SELECT * FROM bd_ohp_book_years WHERE company_id=? AND year_code=? AND deleted_at IS NULL",
        s.c,
        b.year,
      ),
    ),
  };
}
// The open analyses and estimates that keep a version of this profile, with the
// rate that the version in force would give. A tender costing joins them here.
function openCostings(s, a, code, now) {
  const permitted = s
    .all(
      "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
      s.c,
    )
    .map((p) => p.code)
    .filter((projectId) => can(a, "est.estimate.cost", { projectId }));
  return s
    .all(
      `SELECT id,kind,source_code,title,revision,project_id,state,settings,direct_paise,unit_paise FROM est_documents
       WHERE company_id=? AND deleted_at IS NULL AND state IN ('DRAFT','SUBMITTED','RETURNED') AND kind IN ('ANALYSIS','ESTIMATE')
         AND json_extract(settings,'$.ohp.code')=? AND project_id IN (SELECT value FROM json_each(?))
       ORDER BY source_code,revision DESC LIMIT 200`,
      s.c,
      code,
      JSON.stringify(permitted),
    )
    .map((d) => {
      const settings = JSON.parse(d.settings),
        older = !!now && settings.ohp.profileId !== now.id;
      return {
        id: d.id,
        kind: d.kind,
        code: d.source_code,
        title: d.title,
        project: d.project_id,
        state: d.state,
        usedRevision: settings.ohp.revision,
        older,
        ...(d.kind === "ANALYSIS" && {
          unitPaise: d.unit_paise,
          nextPaise: older
            ? breakdown([{ amount: d.direct_paise }], {
                ...settings,
                ohp: keptOf(now),
              }).unit
            : d.unit_paise,
        }),
      };
    });
}
function steps(deps, a, s, r) {
  const planned = chainsOf(s, [profileType])[0].steps;
  if (r.state === "DRAFT")
    return planned.map((x) => ({
      label: x.label,
      people: x.people,
      state: "NEXT",
    }));
  const paper = workflow(deps).protocol(a, {
    docType: profileType,
    docId: r.id,
  });
  return paper.steps.map((x) => ({
    label: x.label,
    // Who decided, or who may.
    people: x.by
      ? [x.by]
      : (planned.find((p) => p.role === x.role)?.people ?? []),
    state: x.state,
    at: x.at ?? null,
  }));
}
export function profile(deps, a, id) {
  const s = ohpRight(deps, a, view),
    r = s.find("ra_ohp_profiles", id);
  check(r, 404, "Profile unavailable");
  const { day, forced, names } = context(s, today(deps)),
    versions = s.all(
      "SELECT * FROM ra_ohp_profiles WHERE company_id=? AND code=? AND deleted_at IS NULL ORDER BY revision DESC",
      s.c,
      r.code,
    ),
    lines = linesOf(s, r.id),
    now = versions.find((v) => forced.has(v.id)),
    beside = normRows(s).filter(
      (n) =>
        n.inForce &&
        (!r.discipline || n.discipline === r.discipline) &&
        (!r.authority_kind || n.authorityKind === r.authority_kind),
    ),
    edit = can(a, ohpEdit);
  return {
    ...shown(s, r, forced, day, names),
    day,
    lines: lines.map((l) => ({
      ...l,
      norms: beside.filter(
        (n) =>
          n.kind === l.kind ||
          (n.kind === "OVERHEAD_PROFIT" && l.kind === "PROFIT"),
      ),
    })),
    waterfall: waterfall(hundred, lines),
    onDirectMilli: onDirect(lines),
    taxes: taxesOf(s, r.id),
    suggestion: suggestion(s, a, day),
    versions: versions.map((v) => ({
      id: v.id,
      revision: v.revision,
      status: statusOf(v, forced, day),
      effectiveFrom: v.effective_from,
      reason: v.reason,
    })),
    steps: steps(deps, a, s, r),
    costings: openCostings(
      s,
      a,
      r.code,
      now && { ...now, lines: linesOf(s, now.id) },
    ),
    heads: overheadHeads(s),
    // The actual percentage of each comes with the benchmarks of finished projects.
    finished: s
      .all(
        "SELECT code,name FROM proj_projects WHERE company_id=? AND done=100 AND deleted_at IS NULL ORDER BY code",
        s.c,
      )
      .filter((p) => can(a, "proj.project.view", { projectId: p.code })),
    canEdit: edit && ["DRAFT", "RETURNED"].includes(r.state),
    canVersion: edit && !versions.some((v) => open.includes(v.state)),
    ...(edit && { disciplines: disciplines(s), states: states(s) }),
  };
}
// What the form needs before a profile is there.
export function blank(deps, a) {
  const s = ohpRight(deps, a, ohpEdit),
    day = today(deps);
  return {
    day,
    disciplines: disciplines(s),
    states: states(s),
    suggestion: suggestion(s, a, day),
  };
}
export function pick(deps, a, q) {
  const s = ohpRight(deps, a, view),
    day = q.date || today(deps),
    value = q.value === undefined || q.value === "" ? null : Number(q.value);
  check(
    date(day) &&
      (value === null || (Number.isSafeInteger(value) && value >= 0)),
    422,
    "Check the date and the value",
  );
  const found = pickProfile(
    s,
    {
      discipline: q.discipline || null,
      authorityKind: q.authorityKind || null,
      bidType: q.bidType || null,
      clientKind: q.clientKind || null,
      valuePaise: value,
    },
    day,
  );
  return {
    day,
    profile: found && {
      ...keptOf(found),
      name: found.name,
      effectiveFrom: found.effective_from,
      onDirectMilli: onDirect(found.lines),
      taxes: taxesOf(s, found.id),
    },
  };
}
// Works out lines that are not saved yet, for the form.
export function tryLines(deps, a, q) {
  ohpRight(deps, a, view);
  let lines;
  try {
    lines = JSON.parse(String(q.lines));
  } catch {
    lines = null;
  }
  const read = readLines(lines);
  return { ...waterfall(hundred, read), onDirectMilli: onDirect(read) };
}
// For the costing of a tender: the lines of a released version with the changes of
// that tender. A change names its reason, and `asBook` takes the percentage of a
// book in place of a typed one. The costing keeps the answer and goes through
// TENDER_COSTING; the profile stays as it is.
export function costingLines(deps, a, profileId, changes = []) {
  const s = ohpRight(deps, a, view),
    row = s.find("ra_ohp_profiles", profileId);
  check(
    row && ["APPROVED", "SUPERSEDED"].includes(row.state),
    422,
    "Choose a released profile",
  );
  const known = normRows(s),
    kept = keptOf({ ...row, lines: linesOf(s, row.id) }),
    lines = withChanges(
      kept.lines,
      changes.map((c) => {
        if (!c?.asBook) return c;
        const norm = known.find((n) => n.id === c.asBook && n.kind === c.kind);
        check(norm, 422, "The book gives no such percentage");
        return { ...c, pctMilli: norm.pctMilli };
      }),
    );
  return {
    ...kept,
    lines,
    changed: lines.filter((l) => l.reason),
    approval: "TENDER_COSTING",
  };
}
export const routes = [
  ["get", "/bd/ohp/profiles", view, (d, a, r) => profiles(d, a, r.query)],
  ["get", "/bd/ohp/profiles/new", ohpEdit, (d, a) => blank(d, a)],
  [
    "get",
    "/bd/ohp/profiles/:id",
    view,
    (d, a, r) => profile(d, a, r.params.id),
  ],
  ["post", "/bd/ohp/profiles", ohpEdit, (d, a, r) => saveProfile(d, a, r.body)],
  [
    "post",
    "/bd/ohp/profiles/:id/submit",
    ohpEdit,
    (d, a, r, key) => {
      submitProfile(d, a, r.params.id, key);
      return { id: r.params.id, state: "SUBMITTED" };
    },
    202,
  ],
  ["get", "/bd/ohp/pick", view, (d, a, r) => pick(d, a, r.query)],
  ["get", "/bd/ohp/waterfall", view, (d, a, r) => tryLines(d, a, r.query)],
  ["get", "/bd/ohp/ho-suggestion", view, (d, a) => hoSuggestion(d, a)],
  [
    "post",
    "/bd/ohp/book-years",
    ohpBooks,
    (d, a, r) => saveBookYear(d, a, r.body),
  ],
  ["get", "/bd/ohp/norms", view, (d, a) => norms(d, a)],
  ["post", "/bd/ohp/norms", ohpNorms, (d, a, r) => saveNorm(d, a, r.body)],
];
