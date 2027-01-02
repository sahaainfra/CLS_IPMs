import {
  assetAccounts as A,
  assetPaper,
  assetsCreate,
  assetsFlag,
  assetsPath,
  assetsVerify,
  assetsView,
  costParts,
  paperKinds,
  ways,
  yearDays,
  yearOf,
} from "../../../../shared/finAssets.js";
import { can } from "../../../platform/authz/index.js";
import { workflow } from "../../../platform/workflow/service.js";
import { isEnabled } from "../../core/flags.js";
import { ensureSeries, issueNumber } from "../../core/numbering/index.js";
import { check } from "../../eng/validators.js";
import { date } from "../../hr/validators.js";
import { atomic, instant, offset, store, today } from "../../updates/store.js";
import { finScope } from "../access.js";
import { lineTax, ourRegistration, supplierFacts } from "../apTax.js";
import { standing, writeJournal } from "../journals.js";
import { partnerOf } from "../posting/parts.js";
import { bookOn, nextDay, wearDue } from "./book.js";
import { bookLines, wearLines } from "./entry.js";
import { classOn } from "./masters.js";
// The papers of an asset: new, cost added while it is put together, put to use,
// moved to another project, and sold, scrapped or lost. The Accounts Manager and
// the CFO approve each, and only then the register and the books change, together.
const assets = "fin_assets",
  papers = "fin_asset_papers",
  costs = "fin_asset_costs",
  places = "fin_asset_places";
const text = (v, word, least, most) => {
  const t = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  check(t.length >= least && t.length <= most, 422, word);
  return t;
};
export const mine = (s, a, right) =>
  s
    .all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .filter((p) => can(a, right, { projectId: p.code }));
function projectIn(s, a, code, right = assetsCreate) {
  check(typeof code === "string" && code, 422, "Choose the project");
  check(
    mine(s, a, right).some((p) => p.code === code),
    403,
    "Project access denied",
  );
  return code;
}
// ---------- what an asset can take from the books ----------
// A debit line of a bill, a receipt or a voucher on a cost account or on the
// capital work in progress, as long as no asset has taken all of it.
const sourceTypes = ["FIN_AP_BILL", "FIN_AP_DIRECT", "INV_GRN", "FIN_VOUCHER"];
const openLines = (s, projectId, lineId = null, notPaper = "", find = "") =>
  s.all(
    `SELECT * FROM (SELECT l.*,a.code account,a.name account_name,j.number journal,j.posting_date,j.source_no,j.source_type,j.narration,j.project_id place,
       coalesce((SELECT j2.partner_name FROM fin_journal_lines j2 WHERE j2.journal_id=j.id AND j2.partner_name IS NOT NULL LIMIT 1),'') party,
       coalesce((SELECT sum(c.amount_paise) FROM fin_asset_costs c JOIN fin_asset_papers p ON p.id=c.paper_id WHERE c.line_id=l.id AND c.deleted_at IS NULL AND p.state IN ('SUBMITTED','RETURNED','APPROVED') AND p.id<>?5),0) taken
       FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id
       WHERE l.company_id=?1 AND (?2 IS NULL OR j.project_id=?2) AND (?3 IS NULL OR l.id=?3) AND l.debit_paise>0 AND (a.kind='EXPENSE' OR a.code='${A.building}')
       AND j.source_type IN (SELECT value FROM json_each(?4)) AND ${standing}
       AND NOT EXISTS(SELECT 1 FROM fin_vouchers v WHERE v.id=j.source_id AND v.reverse_on IS NOT NULL))
       WHERE debit_paise>taken AND (?6='' OR instr(lower(coalesce(source_no,'')||' '||party||' '||coalesce(narration,'')),lower(?6))>0) ORDER BY posting_date DESC,journal DESC,line_no LIMIT 300`,
    s.c,
    projectId,
    lineId,
    JSON.stringify(sourceTypes),
    notPaper,
    find,
  );
/** The newest open costs of a project, or those that hold the words asked for. */
export const sources = (s, projectId, find = "") =>
  openLines(s, projectId, null, "", find).map((l) => ({
    id: l.id,
    sourceNo: l.source_no,
    journal: l.journal,
    day: l.posting_date,
    party: l.party,
    account: l.account + " · " + l.account_name,
    narration: l.narration,
    openPaise: l.debit_paise - l.taken,
  }));
function readCosts(s, projectId, list) {
  check(
    Array.isArray(list) && list.length > 0 && list.length <= 50,
    422,
    "Choose what the asset cost",
  );
  check(
    new Set(list.map((c) => c?.lineId)).size === list.length,
    422,
    "Take each line once",
  );
  return list.map((c) => {
    const [l] = openLines(s, null, String(c?.lineId ?? ""));
    check(l && l.place === projectId, 422, "Choose a cost of the books of this project");
    check(Object.hasOwn(costParts, c.part ?? ""), 422, "Say what the cost is");
    check(
      Number.isSafeInteger(c.amountPaise) &&
        c.amountPaise > 0 &&
        c.amountPaise <= l.debit_paise - l.taken,
      422,
      "An asset takes no more than the line has",
    );
    return { line: l, part: c.part, amount_paise: c.amountPaise };
  });
}
const saveCosts = (s, assetId, paperId, list) => {
  for (const c of list)
    s.save(costs, {
      asset_id: assetId,
      paper_id: paperId,
      line_id: c.line.id,
      part: c.part,
      amount_paise: c.amount_paise,
    });
};
// ---------- the machine ----------
/** The own machines of a project that no asset holds. */
export const freeMachines = (s, projectId) =>
  s.all(
    `SELECT m.id,m.code,m.name||' '||m.site_tag name FROM plant_machines m WHERE m.company_id=? AND m.project_id=? AND m.hired=0 AND m.deleted_at IS NULL
     AND NOT EXISTS(SELECT 1 FROM fin_assets a WHERE a.machine_id=m.id AND a.parent_id IS NULL AND a.state IN ('WAITING','BUILDING','ACTIVE') AND a.deleted_at IS NULL) ORDER BY m.site_tag`,
    s.c,
    projectId,
  );
function machineIn(s, projectId, id) {
  if (!id) return null;
  check(
    freeMachines(s, projectId).some((m) => m.id === id),
    422,
    "Choose an own machine of this project that has no asset yet",
  );
  return id;
}
// ---------- the numbers and the approval ----------
function numberOf(g, series, projectId, key) {
  const { s, deps, actor } = g;
  ensureSeries(deps.db, {
    companyId: s.c,
    series,
    format: series === "FA" ? "{PREFIX}-{SEQ:4}" : "{PREFIX}/{YY}/{SEQ:4}",
    reset: series === "FA" ? "NEVER" : "YEARLY",
    createPermission: assetsCreate,
  });
  return issueNumber(deps.db, {
    companyId: s.c,
    series,
    projectId,
    actor,
    requestKey: key + series,
    at: new Date(instant(deps)),
  });
}
function send(g, asset, fields, key) {
  const { s, deps, actor } = g,
    open = s.one(
      `SELECT number FROM ${papers} WHERE company_id=? AND asset_id=? AND state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL`,
      s.c,
      asset.id,
    );
  check(!open, 409, "The paper " + open?.number + " of this asset waits for its approval");
  const number = numberOf(g, "FAP", asset.project_id, key),
    id = s.save(papers, {
      project_id: asset.project_id,
      asset_id: asset.id,
      number,
      ...fields,
    });
  return {
    id,
    submit: () =>
      workflow(deps).submit(
        actor,
        {
          projectId: asset.project_id,
          docType: assetPaper,
          docNo: number,
          docId: id,
          amount: fields.amount_paise,
        },
        key + ":send",
      ),
  };
}
const reasonIn = (b) =>
  text(b?.reason, "Give the reason in 10 letters or more", 10, 500);
const dayIn = (v, now) => {
  check(date(v) && v <= now, 422, "Choose a day up to today");
  return v;
};
const scope = (deps, a, right = assetsCreate) => {
  const s = finScope(deps, a, right, assetsFlag);
  return { deps, actor: a, s };
};
/** POST /fin/assets: a new asset from the books, or one of the opening balances. */
export function createAsset(deps, a, b, key) {
  const g = scope(deps, a),
    { s } = g;
  return atomic(deps.db, () => {
    const project = projectIn(s, a, b?.projectId),
      now = today(deps),
      opening = b.origin === "OPENING",
      building = !opening && b.building === true,
      usedOn = building ? null : dayIn(b.usedOn, now),
      from = opening ? dayIn(b.openingOn, now) : usedOn,
      cls = classOn(s, String(b.classCode ?? ""), from ?? now),
      parent = b.parentId ? s.find(assets, String(b.parentId)) : null;
    check(cls, 422, "Choose a class with a life on this day");
    check(
      !b.parentId ||
        (parent?.state === "ACTIVE" &&
          !parent.parent_id &&
          parent.project_id === project),
      422,
      "Choose an asset in use",
    );
    const list = opening ? [] : readCosts(s, project, b.costs),
      fields = {
        project_id: project,
        name: text(b.name, "Enter the name of the asset", 3, 120),
        class_code: cls.code,
        machine_id: parent
          ? parent.machine_id
          : machineIn(s, project, b.machineId),
        parent_id: parent?.id ?? null,
        origin: opening ? "OPENING" : "BOOKS",
        cost_paise: list.reduce((n, c) => n + c.amount_paise, 0),
        used_on: usedOn,
      };
    if (opening) {
      const wear = b.openingWearPaise ?? 0;
      check(usedOn < b.openingOn, 422, "The asset was in use before the opening day");
      check(
        Number.isSafeInteger(b.costPaise) && b.costPaise > 0,
        422,
        "Check the amount",
      );
      check(
        Number.isSafeInteger(wear) && wear >= 0 && wear <= b.costPaise,
        422,
        "The depreciation before is not above the cost",
      );
      check(
        b.taxOpeningPaise == null ||
          (Number.isSafeInteger(b.taxOpeningPaise) && b.taxOpeningPaise >= 0),
        422,
        "Check the amount",
      );
      Object.assign(fields, {
        cost_paise: b.costPaise,
        opening_on: b.openingOn,
        opening_wear_paise: wear,
        tax_opening_paise: b.taxOpeningPaise ?? null,
      });
    } else if (usedOn)
      // What was in use before this year is in the opening values of both books.
      check(
        usedOn >= yearDays(yearOf(now))[0],
        422,
        "An asset of an earlier year comes with the opening balances",
      );
    const asset = s.find(
        assets,
        s.save(assets, { ...fields, number: numberOf(g, "FA", project, key) }),
      ),
      paper = send(
        g,
        asset,
        {
          kind: "NEW",
          day: usedOn ?? now,
          amount_paise: fields.cost_paise,
          reason: reasonIn(b),
        },
        key,
      );
    saveCosts(s, asset.id, paper.id, list);
    paper.submit();
    return { id: asset.id, number: asset.number };
  });
}
function assetIn(g, id, right = assetsCreate) {
  const r = g.s.find(assets, String(id));
  check(r && r.state !== "DROPPED", 404, "Asset not found");
  projectIn(g.s, g.actor, r.project_id, right);
  return r;
}
const componentsOf = (s, asset) =>
  s.all(
    `SELECT * FROM ${assets} WHERE company_id=? AND parent_id=? AND state IN ('WAITING','BUILDING','ACTIVE') AND deleted_at IS NULL ORDER BY number`,
    s.c,
    asset.id,
  );
/** An asset with the components that move with it. */
function familyOf(s, asset) {
  const components = componentsOf(s, asset);
  check(
    components.every((x) => x.state === "ACTIVE"),
    409,
    "A component is not in use yet. Finish it first",
  );
  return [asset, ...components];
}
const readers = {
  COST(g, asset, b, now) {
    check(asset.state === "BUILDING", 409, "The asset is in use. Enter a component");
    const list = readCosts(g.s, asset.project_id, b.costs);
    return {
      fields: {
        day: now,
        amount_paise: list.reduce((n, c) => n + c.amount_paise, 0),
      },
      list,
    };
  },
  USE(g, asset, b, now) {
    check(asset.state === "BUILDING", 409, "The asset is in use already");
    const day = dayIn(b.day, now);
    check(
      day >= yearDays(yearOf(now))[0],
      422,
      "Choose a day of this financial year",
    );
    check(
      classOn(g.s, asset.class_code, day),
      422,
      "Choose a class with a life on this day",
    );
    return { fields: { day, amount_paise: asset.cost_paise } };
  },
  MOVE(g, asset, b, now) {
    const { s, actor } = g;
    check(asset.state === "ACTIVE", 409, "The asset is not in use");
    check(!asset.parent_id, 409, "A component moves with its asset");
    const day = dayIn(b.day, now),
      to = projectIn(s, actor, b.toProjectId);
    check(to !== asset.project_id, 422, "Choose another project");
    for (const one of familyOf(s, asset)) checkDay(s, one, day);
    return {
      fields: {
        day,
        amount_paise: bookOn(s, asset).bookPaise,
        to_project_id: to,
        to_machine_id: machineIn(s, to, b.toMachineId),
      },
    };
  },
  OUT(g, asset, b, now) {
    const { s } = g;
    check(asset.state === "ACTIVE", 409, "The asset is not in use");
    check(
      !componentsOf(s, asset).length,
      409,
      "Close its components first",
    );
    check(Object.hasOwn(ways, b.way ?? ""), 422, "Say how the asset left");
    const day = dayIn(b.day, now),
      money = b.moneyPaise ?? 0;
    check(day >= asset.used_on, 422, "The asset was not in use on this day");
    checkDay(s, asset, day);
    check(
      Number.isSafeInteger(money) && money >= (b.way === "SALE" ? 1 : 0),
      422,
      "Enter the money before GST",
    );
    const party = b.partner ? partnerOf(s, b.partner) : null;
    check(!money || party?.code, 422, "Choose who pays from the partner master");
    // An insurance claim is no supply, so it carries no GST.
    check(b.way !== "LOSS" || !b.gstCode, 422, "A claim has no GST");
    const ours = ourRegistration(s, asset.project_id, day),
      theirs = party && supplierFacts(s, party.code, day),
      // A buyer with a registration in our state is billed there.
      states = (theirs?.gstins ?? [])
        .filter((x) => x.status === "ACTIVE")
        .map((x) => x.gstin.slice(0, 2)),
      home = ours?.gstin.slice(0, 2);
    check(!b.gstCode || ours, 422, "Set the GST registration of this project first");
    const tax = lineTax(s, {
      projectId: asset.project_id,
      day,
      code: b.gstCode || null,
      taxablePaise: money,
      // Without a GSTIN the machine is handed over at the site, in our state.
      interstate: states.length > 0 && !states.includes(home),
    });
    return {
      fields: {
        day,
        way: b.way,
        money_paise: money,
        gst_code: b.gstCode || null,
        cgst_paise: tax.cgst,
        sgst_paise: tax.sgst,
        igst_paise: tax.igst,
        partner_code: party?.code ?? null,
        partner_name: party?.name ?? null,
        amount_paise: tax.total,
      },
    };
  },
};
// The wear up to the day before stands in the books first: the month of the paper
// is still open, and every month before it is confirmed.
function checkDay(s, asset, day) {
  const next = nextDay(s, asset);
  check(
    day >= next,
    409,
    "The depreciation up to " + offset(next, -1) + " is in the books already",
  );
  const ended = offset(day.slice(0, 8) + "01", -1);
  check(
    next > ended,
    409,
    "Confirm the depreciation of " + ended.slice(0, 7) + " first",
  );
}
/** POST /fin/assets/:id/papers */
export function createPaper(deps, a, id, b, key) {
  const g = scope(deps, a),
    { s } = g;
  return atomic(deps.db, () => {
    const asset = assetIn(g, id);
    check(
      b?.kind !== "NEW" && Object.hasOwn(readers, b?.kind ?? ""),
      422,
      "Choose what happens to the asset",
    );
    check(b.version === asset.version, 409, "Record changed");
    const reason = reasonIn(b),
      { fields, list } = readers[b.kind](g, asset, b, today(deps)),
      paper = send(g, asset, { kind: b.kind, reason, ...fields }, key);
    if (list) saveCosts(s, asset.id, paper.id, list);
    paper.submit();
    return { id: asset.id, number: asset.number };
  });
}
// ---------- what the approval does ----------
const journal = (g, asset, p, postingDate, lines, more = {}) => {
  const { s } = g,
    { suffix = "", ...rest } = more;
  return writeJournal(s, {
    projectId: asset.project_id,
    voucherType: "JV",
    kind: "POSTING",
    postingDate,
    module: "fin",
    sourceType: assetPaper,
    sourceId: p.id,
    sourceNo: p.number,
    sourceKey: assetPaper + ":" + p.id + suffix,
    narration: [
      p.number,
      asset.number,
      asset.name,
      rest.title ?? paperKinds[p.kind],
    ].join(" · "),
    lines: bookLines(s, postingDate, lines),
    ...rest,
  }).id;
};
/** The cost leaves the accounts of its bills and stands on the asset. */
function capitalise(g, asset, p, day, target) {
  const { s } = g,
    list = s.all(
      `SELECT c.*,l.account_id,a.code account,l.project_id,l.wbs_code,l.cost_code,l.budget_line_id,l.cost_centre,l.profit_centre,l.branch,l.site,l.department,l.employee_code,l.machine_id,l.store_id,l.item_category,j.posting_date
       FROM ${costs} c JOIN fin_journal_lines l ON l.id=c.line_id JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id WHERE c.company_id=? AND c.paper_id=? AND c.deleted_at IS NULL`,
      s.c,
      p.id,
    );
  for (const c of list) {
    const [open] = openLines(s, null, c.line_id, p.id);
    check(
      open && open.debit_paise - open.taken >= c.amount_paise,
      409,
      "A cost of this paper was taken back or taken by another asset",
    );
  }
  const moved = list.filter((c) => c.account !== target),
    total = moved.reduce((n, c) => n + c.amount_paise, 0),
    // Never before the cost itself is in the books.
    on = [day, ...list.map((c) => c.posting_date)].sort().at(-1);
  if (!total) return null;
  return journal(g, asset, p, on, [
    {
      account: target,
      debitPaise: total,
      project: asset.project_id,
      machine: asset.machine_id,
      reference: asset.number,
    },
    ...moved.map((c) => ({
      account: c.account,
      creditPaise: c.amount_paise,
      project: c.project_id,
      wbs: c.wbs_code,
      costCode: c.cost_code,
      budgetLine: c.budget_line_id,
      costCentre: c.cost_centre,
      profitCentre: c.profit_centre,
      branch: c.branch,
      site: c.site,
      department: c.department,
      employee: c.employee_code,
      machine: c.machine_id,
      store: c.store_id,
      itemCategory: c.item_category,
      reference: asset.number,
    })),
  ]);
}
const startPlace = (s, asset, day) =>
  s.save(places, {
    asset_id: asset.id,
    project_id: asset.project_id,
    machine_id: asset.machine_id,
    from_on: day,
  });
const apply = {
  NEW(g, asset, p) {
    const { s } = g,
      parent = asset.parent_id && s.find(assets, asset.parent_id);
    check(
      !parent ||
        (parent.state === "ACTIVE" && parent.project_id === asset.project_id),
      409,
      "The asset of this component left its project",
    );
    if (asset.origin === "OPENING") {
      // Its cost and its wear are in the opening entry of the books.
      s.save(assets, { state: "ACTIVE" }, asset);
      startPlace(s, asset, asset.opening_on);
      return {};
    }
    const building = !asset.used_on,
      cls = classOn(s, asset.class_code, p.day),
      id = capitalise(g, asset, p, p.day, building ? A.building : cls.asset_account);
    s.save(assets, { state: building ? "BUILDING" : "ACTIVE" }, asset);
    if (!building) startPlace(s, asset, asset.used_on);
    return { journal_id: id };
  },
  COST(g, asset, p) {
    const id = capitalise(g, asset, p, p.day, A.building);
    g.s.save(assets, { cost_paise: asset.cost_paise + p.amount_paise }, asset);
    return { journal_id: id };
  },
  USE(g, asset, p) {
    const { s } = g,
      place = { project: asset.project_id, machine: asset.machine_id, reference: asset.number },
      id = journal(g, asset, p, p.day, [
        { account: classOn(s, asset.class_code, p.day).asset_account, debitPaise: asset.cost_paise, ...place },
        { account: A.building, creditPaise: asset.cost_paise, ...place },
      ]);
    s.save(assets, { state: "ACTIVE", used_on: p.day }, asset);
    startPlace(s, asset, p.day);
    return { journal_id: id };
  },
  // The cost and the wear change the project in the books, through the clearing
  // between projects. The wear of the days goes to the project of each day.
  MOVE(g, asset, p) {
    const { s } = g;
    machineIn(s, p.to_project_id, p.to_machine_id);
    let id = null;
    for (const [n, one] of familyOf(s, asset).entries()) {
      checkDay(s, one, p.day);
      const before = wearTo(g, one, p, offset(p.day, -1), ":wear" + n),
        { wearPaise, bookPaise } = bookOn(s, one),
        cls = classOn(s, one.class_code, p.day),
        place = (project, sign) => [
          { account: cls.asset_account, [sign]: one.cost_paise, project, reference: one.number },
          { account: cls.wear_account, [other(sign)]: wearPaise, project, reference: one.number },
          { account: "160011", [other(sign)]: bookPaise, project, reference: one.number },
        ],
        made = journal(
          g,
          one,
          p,
          p.day,
          [...place(p.to_project_id, "debitPaise"), ...place(one.project_id, "creditPaise")],
          { suffix: ":" + n },
        );
      id ??= made ?? before;
      s.save(
        assets,
        { project_id: p.to_project_id, machine_id: p.to_machine_id },
        s.find(assets, one.id),
      );
      const row = s.find(assets, one.id);
      startPlace(s, row, p.day);
    }
    return { journal_id: id, book_paise: bookOn(s, asset).bookPaise };
  },
  OUT(g, asset, p) {
    const { s } = g;
    checkDay(s, asset, p.day);
    wearTo(g, asset, p, offset(p.day, -1), ":wear");
    const { wearPaise, bookPaise } = bookOn(s, asset),
      cls = classOn(s, asset.class_code, p.day),
      result = p.money_paise - bookPaise,
      place = { project: asset.project_id, machine: asset.machine_id, reference: asset.number },
      id = journal(
        g,
        asset,
        p,
        p.day,
        [
          { account: cls.wear_account, debitPaise: wearPaise, ...place },
          {
            account: A.money,
            debitPaise: p.amount_paise,
            ...place,
            partner: p.partner_code && { code: p.partner_code, name: p.partner_name },
          },
          { account: A.loss, debitPaise: result < 0 ? -result : 0, ...place },
          { account: cls.asset_account, creditPaise: asset.cost_paise, ...place },
          { account: A.cgst, creditPaise: p.cgst_paise, project: asset.project_id },
          { account: A.sgst, creditPaise: p.sgst_paise, project: asset.project_id },
          { account: A.igst, creditPaise: p.igst_paise, project: asset.project_id },
          { account: A.profit, creditPaise: result > 0 ? result : 0, ...place },
        ],
        { title: ways[p.way] },
      );
    s.save(assets, { state: "CLOSED", closed_on: p.day }, asset);
    // The record of the machine closes with it: no shift, no diesel, no paper and
    // no service is asked for a machine that left.
    const m = !asset.parent_id && asset.machine_id && s.find("plant_machines", asset.machine_id);
    if (m) s.save("plant_machines", { on_site: 0, working: 0 }, m);
    return { journal_id: id, book_paise: bookPaise };
  },
};
const other = (side) => (side === "debitPaise" ? "creditPaise" : "debitPaise");
/** Writes the wear of an asset up to a day that is not the end of a month. */
function wearTo(g, asset, p, through, suffix) {
  const { s } = g,
    parts = wearDue(s, asset, through);
  let id = null;
  for (const [n, x] of parts.entries()) {
    const made = x.paise
      ? writeJournal(s, {
          projectId: x.project,
          voucherType: "DEP",
          kind: "POSTING",
          postingDate: x.through,
          module: "fin",
          sourceType: assetPaper,
          sourceId: p.id,
          sourceNo: p.number,
          sourceKey: assetPaper + ":" + p.id + suffix + ":" + n,
          narration: [p.number, asset.number, asset.name, "Depreciation", x.from + " – " + x.through].join(" · "),
          lines: wearLines(s, x.through, [{ ...x, reference: asset.number }]),
        }).id
      : null;
    saveWear(s, asset.id, x, { paper_id: p.id, journal_id: made });
    id = made;
  }
  return id;
}
export const saveWear = (s, assetId, x, more) =>
  s.save("fin_asset_wear", {
    asset_id: assetId,
    project_id: x.project,
    machine_id: x.machine,
    from_on: x.from,
    through_on: x.through,
    days: x.days,
    second_shifts: x.shifts,
    extra_paise: x.extraPaise,
    amount_paise: x.paise,
    ...more,
  });
export const assetResolvers = (deps) => ({
  [assetPaper]: {
    chain: assetPaper,
    withdrawReturned: true,
    places(d) {
      const p = store(deps, { companyId: d.company_id }).find(papers, d.doc_id);
      return [...new Set([p.project_id, p.to_project_id].filter(Boolean))];
    },
    canView(a, id) {
      const p = store(deps, a).find(papers, id);
      return (
        !!p &&
        isEnabled(deps.db, assetsFlag, deps.config.mode, a.companyId) &&
        can(a, assetsView, { projectId: p.project_id })
      );
    },
    resubmitAmount: (a, d) => store(deps, a).find(papers, d.doc_id).amount_paise,
    beforeAction(a, d, _task, action) {
      const p = store(deps, a).find(papers, d.doc_id);
      check(
        action !== "approve" || p.created_by !== a.userId,
        403,
        "The maker cannot approve",
      );
    },
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        p = s.find(papers, d.doc_id),
        x = s.find(assets, p.asset_id);
      return {
        asset: [x.number, x.name, paperKinds[p.kind], p.day, p.way && ways[p.way], p.partner_name, p.reason].filter(Boolean),
      };
    },
    card(d) {
      const s = store(deps, { companyId: d.company_id }),
        p = s.find(papers, d.doc_id),
        x = s.find(assets, p.asset_id);
      return {
        vendor: x.number + " · " + x.name,
        note: paperKinds[p.kind],
        link: assetLink(x),
      };
    },
    onDecision(a, d) {
      const s = store(deps, a),
        p = s.find(papers, d.doc_id);
      if (p.state === d.status) return;
      const asset = s.find(assets, p.asset_id),
        g = { s, deps, actor: a };
      let done = {};
      if (d.status === "APPROVED") {
        check(p.amount_paise === d.amount, 409, "The amount changed");
        done = apply[p.kind](g, asset, p);
      } else if (["REJECTED", "WITHDRAWN"].includes(d.status) && p.kind === "NEW")
        s.save(assets, { state: "DROPPED" }, asset);
      s.save(papers, { state: d.status, ...done }, p);
    },
  },
});
export const assetLink = (x) =>
  assetsPath + "?" + new URLSearchParams({ project: x.project_id, id: x.id });
// ---------- the check at the machine ----------
/** POST /fin/assets/:id/checks: the person at the machine says that it is there. */
export function checkAsset(deps, a, id, b) {
  const g = scope(deps, a, assetsVerify),
    { s } = g;
  return atomic(deps.db, () => {
    const asset = assetIn(g, id, assetsVerify);
    check(
      ["ACTIVE", "BUILDING"].includes(asset.state),
      409,
      "The asset is not in use",
    );
    check(typeof b?.found === "boolean", 422, "Say whether the asset is there");
    const note = typeof b.note === "string" ? b.note.trim() : "";
    check(
      note.length <= 300 && (b.found || note.length >= 5),
      422,
      "Say where you looked",
    );
    s.save("fin_asset_checks", {
      asset_id: asset.id,
      project_id: asset.project_id,
      day: today(deps),
      found: b.found ? 1 : 0,
      note: note || null,
    });
    return { id: asset.id };
  });
}
