import {
  badges,
  bankCheck,
  coolingKey,
  formats,
  groupLink,
  holderOf,
  partnerOptions,
  partnerPapers,
  partnerView,
  registerFilters,
} from "../../../shared/partners.js";
import { can } from "../../platform/authz/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { check, valid } from "../eng/validators.js";
import { atomic, offset, store, today } from "../updates/store.js";
import { partnerProjects, partnerScope, rightsOf } from "./partnerAccess.js";
import { checkResult, checkOf, summary, urlOf } from "./partnerChanges.js";
import { ifscMaster, shown } from "./partnerFields.js";
import {
  bankAccounts,
  coolingDays,
  detailsOf,
  groupMembers,
  linked,
  openChange,
  panDiffers,
  payableAccount,
  readNumber,
  saveAccount,
  statutoryOf,
} from "./partnerMaster.js";
const banks = "mdm_partner_banks",
  soon = 30;
const optionsOf = (s) =>
  Object.fromEntries(
    partnerOptions.map(({ key }) => [key.slice(8), s.option(key)]),
  );
// How each part of the tax details stands: there with its paper, soon over, or
// not there.
export function badgesOf(s, v, day) {
  const on = optionsOf(s),
    paper = (key) => !!v.documents?.[key],
    { ldc } = v;
  return {
    pan: !v.pan
      ? on.pan_required
        ? "MISSING"
        : null
      : paper("panCard")
        ? "CHECKED"
        : "MISSING",
    gst: !v.gstins.length
      ? null
      : panDiffers(v)
        ? "DIFFERS"
        : paper("gst") && v.gstins.every((g) => g.checkedOn)
          ? "CHECKED"
          : "MISSING",
    msme:
      !on.msme_flag || !v.msme ? null : paper("udyam") ? "CHECKED" : "MISSING",
    ldc:
      !on.ldc_tracking || !ldc
        ? null
        : ldc.to < day
          ? "EXPIRED"
          : ldc.to <= offset(day, soon)
            ? "EXPIRING"
            : paper("lower")
              ? "CHECKED"
              : "MISSING",
  };
}
const worst = ["MISSING", "DIFFERS", "EXPIRED", "EXPIRING", "CHECKED"];
const head = (g) => {
  const { s, row, code, projectId } = g,
    f = detailsOf(row),
    change = openChange(s, code),
    registration = s.one(
      "SELECT r.id,r.reference FROM ctr_subcontractors r JOIN mdm_catalog p ON p.id=r.partner_id WHERE r.company_id=? AND p.code=? AND r.deleted_at IS NULL ORDER BY r.reference LIMIT 1",
      s.c,
      code,
    );
  return {
    partner: {
      id: row.id,
      code,
      name: row.name,
      kind: f.kind,
      city: f.city ?? "",
      project: projectId,
    },
    options: optionsOf(s),
    change: change ? summary(s, change) : null,
    registration: registration ?? null,
    group: groupMembers(s, code),
    can: rightsOf(g),
  };
};
export function readStatutory(deps, a, ref, q = {}) {
  const g = partnerScope(deps, a, ref, partnerView, q.projectId || "all"),
    { s, row } = g,
    day = today(deps),
    v = statutoryOf(row);
  return {
    ...head(g),
    statutory: v,
    holder: holderOf(v.pan),
    badges: badgesOf(s, v, day),
    daysLeft: v.ldc
      ? Math.round((Date.parse(v.ldc.to) - Date.parse(day)) / 86400000)
      : null,
    papers: Object.entries(partnerPapers).map(([key, label]) => ({
      key,
      label,
      name: v.documents?.[key]?.name ?? "",
      url: v.documents?.[key] ? urlOf(deps, a, v.documents[key].fileId) : null,
    })),
    sections: s.all(
      "SELECT DISTINCT code,nature AS name FROM mdm_tds_sections WHERE company_id=? AND law='INCOME_TAX' AND state='ACTIVE' AND deleted_at IS NULL ORDER BY code",
      s.c,
    ),
  };
}
export function readBanks(deps, a, ref, q = {}) {
  const g = partnerScope(deps, a, ref, partnerView, q.projectId || "all"),
    { s, code } = g,
    day = today(deps),
    { ready, why } = payableAccount(s, code, day);
  return {
    ...head(g),
    coolingDays: coolingDays(s),
    payment: { ready, why },
    accounts: bankAccounts(s, code).map((r) => ({
      id: r.id,
      ...shown(r),
      primary: !!r.is_primary,
      state: r.state,
      check: checkOf(s, r),
      changedOn: r.changed_on,
      payableFrom: r.payable_from,
      cooling: r.state === "ACTIVE" && day < r.payable_from,
      source: r.source,
      proof: r.proof_file_id ? urlOf(deps, a, r.proof_file_id) : null,
    })),
  };
}
function accountOf(g, id) {
  const r = valid(id) && g.s.find(banks, id);
  check(r?.partner_code === g.code, 404, "Bank account not found");
  return r;
}
export function bankNumber(deps, a, ref, id) {
  const g = partnerScope(deps, a, ref),
    r = accountOf(g, id);
  check(rightsOf(g).number, 403, "Only the Finance Head sees the full number");
  return atomic(deps.db, () => ({
    number: readNumber(
      deps,
      a,
      banks,
      r,
      r.number_sealed,
      "Viewed the full account number",
    ),
  }));
}
// An account that came with a registration is checked here.
export function checkAccount(deps, a, ref, id, b) {
  return atomic(deps.db, () => {
    const g = partnerScope(deps, a, ref, bankCheck),
      r = accountOf(g, id);
    check(r.state === "ACTIVE", 409, "This bank account is stopped");
    check(
      r.created_by !== a.userId || r.check_state !== "NOT_CHECKED",
      403,
      "The maker does not check or approve their own paper",
    );
    saveAccount(g, checkResult(deps, a, b, r.holder), r);
    return readBanks(deps, a, ref);
  });
}
export function linkPartner(deps, a, ref, b) {
  return atomic(deps.db, () => {
    const g = partnerScope(deps, a, ref, groupLink),
      other = partnerScope(deps, a, b?.partner, groupLink),
      { s, code } = g;
    check(other.code !== code, 422, "Choose another partner");
    check(
      valid(b.reason) && b.reason.trim().length >= 5,
      422,
      "Give the reason",
    );
    check(
      !linked(s, code, other.code),
      409,
      "These partners are in one group already",
    );
    const row = (c) =>
        s.one(
          "SELECT * FROM mdm_partner_groups WHERE company_id=? AND partner_code=? AND deleted_at IS NULL",
          s.c,
          c,
        ),
      [mine, theirs] = [code, other.code].map(row),
      key = mine?.group_key ?? theirs?.group_key ?? code,
      reason = b.reason.trim();
    // Two groups become one.
    if (mine && theirs)
      for (const r of s.all(
        "SELECT * FROM mdm_partner_groups WHERE company_id=? AND group_key=? AND deleted_at IS NULL",
        s.c,
        theirs.group_key,
      ))
        s.save("mdm_partner_groups", { group_key: key }, r);
    for (const [c, old] of [
      [code, mine],
      [other.code, theirs],
    ])
      if (!old)
        s.save("mdm_partner_groups", {
          group_key: key,
          partner_code: c,
          reason,
        });
    return groupMembers(s, code);
  });
}
export function ifscLookup(deps, a, ifsc) {
  partnerProjects(deps, a);
  check(formats.ifsc.test(ifsc ?? ""), 422, "Check the IFSC");
  const known = ifscMaster(store(deps, a), ifsc);
  return { ifsc, bank: known?.bank ?? "", branch: known?.branch ?? "" };
}
// Every partner once, also when two projects have it.
const tax = (path) => "json_extract(p.details,'$.statutory." + path + "')";
const partOf = {
  "": () => ["1=1"],
  missing: (s) => [
    [
      s.option("mdm.opt.pan_required") && "COALESCE(" + tax("pan") + ",'')=''",
      "NOT EXISTS(SELECT 1 FROM mdm_partner_banks b WHERE b.company_id=p.company_id AND b.partner_code=p.code AND b.is_primary=1 AND b.deleted_at IS NULL)",
    ]
      .filter(Boolean)
      .join(" OR "),
  ],
  expiring: (s, day) =>
    s.option("mdm.opt.ldc_tracking")
      ? [tax("ldc.to") + "<=?", offset(day, soon)]
      : ["1=0"],
  waiting: () => [
    "EXISTS(SELECT 1 FROM mdm_partner_changes c WHERE c.company_id=p.company_id AND c.partner_code=p.code AND c.state IN ('SUBMITTED','RETURNED') AND c.deleted_at IS NULL)",
  ],
};
export function partnerRegister(deps, a, q = {}) {
  const { all, projects } = partnerProjects(deps, a, q.projectId),
    s = store(deps, a),
    day = today(deps),
    { search = "", filter = "", page = "1", size = "50" } = q;
  check(
    typeof search === "string" &&
      search.length <= 100 &&
      Object.hasOwn(registerFilters, filter) &&
      /^[1-9]\d{0,4}$/.test(page) &&
      /^\d{1,3}$/.test(size) &&
      +size > 0 &&
      +size <= 500,
    422,
    "Check the filter",
  );
  const codes = JSON.stringify(projects.map((p) => p.code)),
    text = search.trim().toLowerCase(),
    // A person may look for a partner by the whole PAN or GSTIN.
    where = (key) => {
      const [rule, ...values] = partOf[key](s, day);
      return [
        `FROM mdm_catalog p WHERE p.company_id=? AND p.page='partners' AND p.state='APPROVED' AND p.deleted_at IS NULL
 AND p.project_id IN (SELECT value FROM json_each(?))
 AND NOT EXISTS(SELECT 1 FROM mdm_catalog o WHERE o.company_id=p.company_id AND o.page='partners' AND o.state='APPROVED' AND o.deleted_at IS NULL AND o.code=p.code AND o.project_id<p.project_id AND o.project_id IN (SELECT value FROM json_each(?)))
 AND (?='' OR lower(p.name) LIKE ? OR lower(p.code) LIKE ? OR EXISTS(SELECT 1 FROM mdm_partner_ids i WHERE i.company_id=p.company_id AND i.partner_code=p.code AND i.value=? AND i.deleted_at IS NULL))
 AND (${rule})`,
        [
          s.c,
          codes,
          codes,
          text,
          "%" + text + "%",
          "%" + text + "%",
          text.toUpperCase(),
          ...values,
        ],
      ];
    };
  const [from, args] = where(filter),
    count = (key) => {
      const [sql, values] = where(key);
      return s.one("SELECT count(*) n " + sql, ...values).n;
    };
  const rows = s
    .all(
      "SELECT p.* " + from + " ORDER BY lower(p.name),p.code LIMIT ? OFFSET ?",
      ...args,
      +size,
      (+page - 1) * +size,
    )
    .map((r) => registerRow(s, r, day));
  return {
    projects: all,
    counts: Object.fromEntries(
      Object.keys(registerFilters).map((key) => [key, count(key)]),
    ),
    rows,
    total: count(filter),
    page: +page,
    size: +size,
  };
}
export function registerRow(s, r, day) {
  const v = statutoryOf(r),
    b = badgesOf(s, v, day),
    main = bankAccounts(s, r.code).find((x) => x.is_primary),
    on = optionsOf(s),
    state = [...Object.values(b), main ? null : "MISSING"]
      .filter(Boolean)
      .sort((x, y) => worst.indexOf(x) - worst.indexOf(y))[0];
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    kind: detailsOf(r).kind,
    project: r.project_id,
    // The whole number stands on the page of the partner.
    pan: v.pan ? "•••• " + v.pan.slice(-4) : "",
    states: v.gstins.map((g) => g.stateCode),
    msme: on.msme_flag ? (v.msme?.category ?? "") : "",
    ldcTo: on.ldc_tracking ? (v.ldc?.to ?? "") : "",
    bank: main?.bank ?? "",
    last4: main?.number_last4 ?? "",
    check: main ? main.check_state : "",
    badge: state ?? "CHECKED",
    label: badges[state ?? "CHECKED"],
    waiting: openChange(s, r.code)?.reference ?? "",
  };
}
export function partnerSettings(deps, a) {
  const { projects } = partnerProjects(deps, a),
    s = store(deps, a);
  return {
    canChange: projects.some((p) => can(a, bankCheck, { projectId: p.code })),
    options: partnerOptions.map((o) => ({ ...o, on: s.option(o.key) })),
    coolingDays: coolingDays(s),
  };
}
// The options and the days hold for the whole company.
export function savePartnerSetting(deps, a, b) {
  const s = store(deps, a),
    projects = s.all(
      "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
      s.c,
    );
  partnerProjects(deps, a);
  check(
    projects.every((p) => can(a, bankCheck, { projectId: p.code })),
    403,
    "Finance changes these options",
  );
  check(
    valid(b?.reason) && b.reason.trim().length >= 5,
    422,
    "Give the reason",
  );
  return atomic(deps.db, () => {
    const option = partnerOptions.find((o) => o.key === b.key);
    check(
      option || b.key === coolingKey,
      422,
      "Choose an option",
    );
    const before = option ? s.option(b.key) : coolingDays(s);
    if (option) {
      check(typeof b.value === "boolean", 422, "Choose On or Off");
      s.save(
        "ui_options",
        { code: b.key, enabled: Number(b.value) },
        s.one(
          "SELECT * FROM ui_options WHERE company_id=? AND code=?",
          s.c,
          b.key,
        ),
      );
    } else {
      check(
        Number.isSafeInteger(b.value) && b.value >= 0 && b.value <= 60,
        422,
        "Enter 0 to 60 days",
      );
      for (const { code } of projects)
        s.save(
          "core_parameters",
          {
            project_id: code,
            code: b.key,
            setting_value: String(b.value),
            state: "Live",
          },
          s.one(
            "SELECT * FROM core_parameters WHERE company_id=? AND project_id=? AND code=?",
            s.c,
            code,
            b.key,
          ),
        );
    }
    writeAudit(
      deps.db,
      s.c,
      "mdm_partner_options",
      b.key,
      { value: before },
      { value: b.value, reason: b.reason.trim() },
      a.userId,
    );
    return partnerSettings(deps, a);
  });
}
