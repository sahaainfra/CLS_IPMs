import {
  assetPaper,
  assetsConfirm,
  assetsCreate,
  assetsFlag,
  assetsVerify,
  assetsView,
  registerOption,
  yearDays,
  yearName,
  yearOf,
} from "../../../../shared/finAssets.js";
import { monthDays } from "../../../../shared/finCentres.js";
import { settingsRight } from "../../../../shared/finOptions.js";
import { can } from "../../../platform/authz/index.js";
import { workflow } from "../../../platform/workflow/service.js";
import { check } from "../../eng/validators.js";
import { date } from "../../hr/validators.js";
import { taxBook } from "../../mdm/tax.js";
import { checklist, rulesFor } from "../../plant/master.js";
import { projectRegister } from "../../plant/service.js";
import { offset, today } from "../../updates/store.js";
import { finScope } from "../access.js";
import { waitingItems } from "../changes.js";
import { costSheets } from "../centres/machines.js";
import { machineResults } from "../centres/statement.js";
import { balanceOf } from "../journals.js";
import { optionValue } from "../options.js";
import { paperLinks } from "../trace.js";
import { bookOn, monthsLater, wdvBp } from "./book.js";
import { blockRows, classOn, classRows, openingOf } from "./masters.js";
import { confirmed, newestMonth } from "./months.js";
import { freeMachines, mine, sources } from "./papers.js";
import { taxYear } from "./tax.js";
// The register: what each asset cost, what it is worth in the two books, where it
// stands, the papers of its machine, and what each machine earns against its cost.
const sum = (rows, read) => rows.reduce((n, r) => n + (read(r) ?? 0), 0);
function pageScope(deps, a, q = {}, right = assetsView) {
  const s = finScope(deps, a, right, assetsFlag),
    all = mine(s, a, right),
    asked = q.projectId && q.projectId !== "all" ? String(q.projectId) : null,
    projects = asked ? all.filter((p) => p.code === asked) : all;
  check(projects.length, 403, "Project access denied");
  return {
    deps,
    actor: a,
    s,
    projects,
    // Figures of the company are for a person who sees every project.
    company:
      all.length ===
      s.one(
        "SELECT count(*) n FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
        s.c,
      ).n,
  };
}
const yearIn = (v, now) => {
  const y = v === undefined ? yearOf(now) : Number(v);
  check(
    Number.isInteger(y) && y >= 2000 && y <= yearOf(now),
    422,
    "Choose the financial year",
  );
  return y;
};
const papersOn = (deps, s, project) => {
  const rules = rulesFor(s),
    g = projectRegister(deps, s, project),
    machines = new Map(g.lists.machinesOnSite.map((m) => [m.id, m]));
  return (id) => {
    const m = machines.get(id);
    return m ? checklist(s, g, m, rules).filter((r) => r.needed || r.status !== "Not needed") : [];
  };
};
/** The word of the papers of a machine: the first that ended, is missing or ends
 * soon, or that all are valid. */
const paperWord = (list) => {
  const worst =
    list.find((r) => r.status === "Ended") ??
    list.find((r) => r.status === "Missing") ??
    list.find((r) => r.action);
  return list.length
    ? worst
      ? {
          state:
            worst.status === "Ended"
              ? "ENDED"
              : worst.status === "Missing"
                ? "MISSING"
                : "ENDS",
          paper: worst.label,
          on: worst.expiry ?? null,
        }
      : { state: "VALID", paper: null, on: null }
    : null;
};
const placeOf = (s, id) => {
  const m = id && s.find("plant_machines", id);
  return m ? { id: m.id, code: m.code, tag: m.site_tag, name: m.name + " " + m.site_tag } : null;
};
/** GET /fin/assets */
export function assetRegister(deps, a, q = {}) {
  const g = pageScope(deps, a, q),
    { s } = g,
    now = today(deps),
    codes = new Set(g.projects.map((p) => p.code)),
    both = optionValue(s, registerOption).on,
    year = yearOf(now),
    blocks = both ? taxYear(s, year) : [],
    tax = new Map(blocks.flatMap((b) => b.rows.map((r) => [r.id, r]))),
    list = s
      .all(
        "SELECT * FROM fin_assets WHERE company_id=? AND state<>'DROPPED' AND deleted_at IS NULL ORDER BY state='CLOSED',number",
        s.c,
      )
      .filter((x) => codes.has(x.project_id)),
    papers = new Map(
      g.projects
        .filter((p) => list.some((x) => x.machine_id && x.project_id === p.code))
        .map((p) => [p.code, papersOn(deps, s, p)]),
    ),
    open = new Map(
      s
        .all(
          "SELECT asset_id,number,kind,state FROM fin_asset_papers WHERE company_id=? AND state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL",
          s.c,
        )
        .map((p) => [p.asset_id, { number: p.number, kind: p.kind, state: p.state }]),
    ),
    rows = list.map((x) => {
      const { wearPaise, bookPaise } = bookOn(s, x),
        t = tax.get(x.id),
        cls = classOn(s, x.class_code, now);
      return {
        id: x.id,
        number: x.number,
        name: x.name,
        classCode: x.class_code,
        className: cls?.name ?? x.class_code,
        confirmed: !!cls?.confirmed,
        machine: placeOf(s, x.machine_id),
        parentId: x.parent_id,
        project: x.project_id,
        state: x.state,
        usedOn: x.used_on,
        closedOn: x.closed_on,
        costPaise: x.cost_paise,
        wearPaise,
        bookPaise: x.state === "CLOSED" ? 0 : bookPaise,
        taxPaise: t?.known ? t.closingPaise : null,
        papers:
          x.machine_id && !x.parent_id && x.state !== "CLOSED"
            ? paperWord(papers.get(x.project_id)(x.machine_id))
            : null,
        waiting: open.get(x.id) ?? null,
      };
    }),
    live = rows.filter((r) => ["ACTIVE", "BUILDING"].includes(r.state));
  return {
    projects: g.projects,
    year,
    yearName: yearName(year),
    both,
    rows,
    totals: {
      costPaise: sum(live, (r) => r.costPaise),
      wearPaise: sum(live, (r) => r.wearPaise),
      bookPaise: sum(live, (r) => r.bookPaise),
    },
    blocks: g.company
      ? blocks.map(({ rows: own, ...b }) => ({
          ...b,
          additions: own.filter((r) => r.additionPaise).length,
          shorts: own.filter((r) => r.short).length,
          outs: own.filter((r) => r.out).length,
        }))
      : [],
    books: g.company && !(q.projectId && q.projectId !== "all") ? inBooks(s) : [],
    openRates: live.some((r) => !r.confirmed),
    can: {
      create: mine(s, a, assetsCreate).length > 0,
    },
  };
}
// The register against the accounts of its classes: a voucher that somebody wrote
// on an account of an asset shows here.
function inBooks(s) {
  const live = s.all(
      "SELECT * FROM fin_assets WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL",
      s.c,
    ),
    figures = new Map(),
    add = (account, kind, paise) => {
      const x = figures.get(account) ?? { account, kind, registerPaise: 0 };
      x.registerPaise += paise;
      figures.set(account, x);
    };
  for (const [r] of classRows(s)) {
    add(r.asset_account, "COST", 0);
    add(r.wear_account, "WEAR", 0);
  }
  for (const x of live) {
    const cls = classOn(s, x.class_code, today(s.deps));
    if (!cls) continue;
    add(cls.asset_account, "COST", x.cost_paise);
    add(cls.wear_account, "WEAR", bookOn(s, x).wearPaise);
  }
  return [...figures.values()].map((x) => {
    const booksPaise =
      balanceOf(s, x.account) * (x.kind === "WEAR" ? -1 : 1) || 0;
    return {
      ...x,
      name: s.one(
        "SELECT name FROM fin_accounts WHERE company_id=? AND code=?",
        s.c,
        x.account,
      )?.name,
      booksPaise,
      equal: booksPaise === x.registerPaise,
    };
  });
}
/** GET /fin/assets/:id */
export function assetPage(deps, a, id) {
  const s = finScope(deps, a, assetsView, assetsFlag),
    x = s.find("fin_assets", String(id));
  check(x && x.state !== "DROPPED", 404, "Asset not found");
  const place = { projectId: x.project_id };
  check(can(a, assetsView, place), 403, "Project access denied");
  const now = today(deps),
    cls = classOn(s, x.class_code, now),
    { wearPaise, bookPaise } = bookOn(s, x),
    year = yearOf(now),
    block =
      cls?.tax_block && x.used_on
        ? taxYear(s, year).find((b) => b.block === cls.tax_block)
        : null,
    tax = block?.rows.find((r) => r.id === x.id),
    project = s.one(
      "SELECT * FROM proj_projects WHERE company_id=? AND code=?",
      s.c,
      x.project_id,
    ),
    who = (userId) => s.find("iam_users", userId)?.name ?? null,
    papers = s.all(
      "SELECT p.*,j.number journal FROM fin_asset_papers p LEFT JOIN fin_journals j ON j.id=p.journal_id WHERE p.company_id=? AND p.asset_id=? AND p.deleted_at IS NULL ORDER BY p.created_at DESC,p.number DESC",
      s.c,
      x.id,
    ),
    costs = s.all(
      `SELECT c.part,c.amount_paise,j.source_type,j.source_id,j.source_no,j.posting_date,j.number journal FROM fin_asset_costs c JOIN fin_asset_papers p ON p.id=c.paper_id JOIN fin_journal_lines l ON l.id=c.line_id JOIN fin_journals j ON j.id=l.journal_id
       WHERE c.company_id=? AND c.asset_id=? AND p.state IN ('SUBMITTED','RETURNED','APPROVED') AND c.deleted_at IS NULL ORDER BY j.posting_date,c.part`,
      s.c,
      x.id,
    ),
    link = paperLinks(
      s,
      a,
      costs.map((c) => ({ type: c.source_type, id: c.source_id })),
    ),
    wear = s.all(
      "SELECT w.*,j.number journal FROM fin_asset_wear w LEFT JOIN fin_journals j ON j.id=w.journal_id WHERE w.company_id=? AND w.asset_id=? AND w.deleted_at IS NULL ORDER BY w.from_on DESC",
      s.c,
      x.id,
    );
  return {
    id: x.id,
    version: x.version,
    number: x.number,
    name: x.name,
    state: x.state,
    origin: x.origin,
    project: x.project_id,
    projectName: project.name,
    machine: placeOf(s, x.machine_id),
    parent: x.parent_id
      ? (({ id: pid, number, name }) => ({ id: pid, number, name }))(
          s.find("fin_assets", x.parent_id),
        )
      : null,
    components: s.all(
      "SELECT id,number,name,state,cost_paise costPaise FROM fin_assets WHERE company_id=? AND parent_id=? AND state<>'DROPPED' AND deleted_at IS NULL ORDER BY number",
      s.c,
      x.id,
    ),
    usedOn: x.used_on,
    closedOn: x.closed_on,
    openingOn: x.opening_on,
    openingWearPaise: x.opening_wear_paise,
    costPaise: x.cost_paise,
    wearPaise,
    bookPaise: x.state === "CLOSED" ? 0 : bookPaise,
    life: cls && {
      code: cls.code,
      name: cls.name,
      method: cls.method,
      months: cls.life_months,
      residualBp: cls.residual_bp,
      rateBp: cls.method === "WDV" ? wdvBp(cls) : null,
      secondShiftBp: cls.second_shift_bp,
      confirmed: !!cls.confirmed,
      endsOn: x.used_on ? offset(monthsLater(x.used_on, cls.life_months), -1) : null,
    },
    tax: tax && {
      block: block.name,
      yearName: block.yearName,
      rateBp: block.rateBp,
      shortBp: block.shortBp,
      shortDays: block.shortDays,
      confirmed: block.confirmed,
      ...tax,
    },
    costs: costs.map((c) => ({
      part: c.part,
      amountPaise: c.amount_paise,
      day: c.posting_date,
      sourceNo: c.source_no,
      journal: c.journal,
      paper: link(c.source_type, c.source_id),
    })),
    wear: wear.map((w) => ({
      id: w.id,
      from: w.from_on,
      through: w.through_on,
      days: w.days,
      project: w.project_id,
      shifts: w.second_shifts,
      extraPaise: w.extra_paise,
      paise: w.amount_paise,
      journal: w.journal,
    })),
    places: s
      .all(
        "SELECT * FROM fin_asset_places WHERE company_id=? AND asset_id=? AND deleted_at IS NULL ORDER BY from_on DESC",
        s.c,
        x.id,
      )
      .map((p) => ({ project: p.project_id, from: p.from_on, machine: placeOf(s, p.machine_id)?.code ?? null })),
    papers: papers.map((p) => ({
      id: p.id,
      number: p.number,
      kind: p.kind,
      state: p.state,
      day: p.day,
      amountPaise: p.amount_paise,
      moneyPaise: p.money_paise,
      taxPaise: p.cgst_paise + p.sgst_paise + p.igst_paise,
      bookPaise: p.book_paise,
      resultPaise:
        p.kind === "OUT" && p.state === "APPROVED" ? p.money_paise - p.book_paise : null,
      way: p.way,
      party: p.partner_name,
      to: p.to_project_id,
      reason: p.reason,
      journal: p.journal,
      maker: who(p.created_by),
      mine: p.created_by === a.userId,
      waitingWith: ["SUBMITTED", "RETURNED"].includes(p.state)
        ? workflow(deps).waitingNames(a, assetPaper, p.id)
        : [],
    })),
    checks: s
      .all(
        "SELECT * FROM fin_asset_checks WHERE company_id=? AND asset_id=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 20",
        s.c,
        x.id,
      )
      .map((c) => ({ id: c.id, day: c.day, found: !!c.found, note: c.note, by: who(c.created_by), project: c.project_id })),
    machinePapers:
      x.machine_id && x.state !== "CLOSED"
        ? papersOn(deps, s, project)(x.machine_id).map((r) => ({
            label: r.label,
            status: r.status,
            action: !!r.action,
            number: r.number ?? null,
            expiry: r.expiry ?? null,
          }))
        : [],
    can: {
      paper:
        can(a, assetsCreate, place) &&
        ["ACTIVE", "BUILDING"].includes(x.state) &&
        !papers.some((p) => ["SUBMITTED", "RETURNED"].includes(p.state)),
      check: can(a, assetsVerify, place) && ["ACTIVE", "BUILDING"].includes(x.state),
    },
  };
}
/** The asset of a machine, for the page of the machine in Machinery. */
export function assetOfMachine(deps, a, q = {}) {
  const s = finScope(deps, a, assetsView, assetsFlag),
    m = s.find("plant_machines", String(q.machineId ?? ""));
  check(
    m && can(a, assetsView, { projectId: m.project_id }),
    403,
    "Project access denied",
  );
  const x = s.one(
    "SELECT * FROM fin_assets WHERE company_id=? AND machine_id=? AND parent_id IS NULL AND state NOT IN ('WAITING','DROPPED') AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
    s.c,
    m.id,
  );
  return {
    asset: x && {
      id: x.id,
      number: x.number,
      name: x.name,
      project: x.project_id,
      state: x.state,
      costPaise: x.cost_paise,
      bookPaise: x.state === "CLOSED" ? 0 : bookOn(s, x).bookPaise,
    },
  };
}
// ---------- what each machine earns ----------
const monthList = (from, to) => {
  const out = [];
  for (let m = from; m <= to; m = monthsLater(m + "-01", 1).slice(0, 7)) out.push(m);
  return out;
};
/** GET /fin/assets/machine-return: the hire that the books charged for an own
 * machine, less its depreciation, its operator and its repairs. */
export function machineReturn(deps, a, q = {}) {
  const g = pageScope(deps, a, q),
    { s } = g,
    newest = newestMonth(deps),
    to = q.to ?? q.month ?? newest,
    from = q.from ?? q.month ?? to;
  check(
    [from, to].every((m) => typeof m === "string" && date(m + "-01")) &&
      from <= to &&
      monthList(from, to).length <= 24,
    422,
    "Choose the first and the last month",
  );
  const days = { from: monthDays(from)[0], to: monthDays(to)[1] },
    all = monthList(from, to),
    codes = new Set(g.projects.map((p) => p.code)),
    // By the machine of each day: an asset that moved left its wear there.
    wear = new Map(
      s
        .all(
          "SELECT machine_id id,sum(amount_paise) paise FROM fin_asset_wear WHERE company_id=? AND machine_id IS NOT NULL AND project_id IN (SELECT value FROM json_each(?)) AND through_on BETWEEN ? AND ? AND deleted_at IS NULL GROUP BY machine_id",
          s.c,
          JSON.stringify([...codes]),
          days.from,
          days.to,
        )
        .map((w) => [w.id, w.paise]),
    ),
    earned = new Map(
      machineResults(s, g.projects, days).map((m) => [m.machineId, m]),
    ),
    assets = s
      .all(
        "SELECT * FROM fin_assets WHERE company_id=? AND machine_id IS NOT NULL AND state IN ('ACTIVE','CLOSED') AND deleted_at IS NULL ORDER BY number",
        s.c,
      )
      .filter((x) => codes.has(x.project_id) && !(x.closed_on && x.closed_on < days.from)),
    ids = [...new Set([...assets.map((x) => x.machine_id), ...earned.keys(), ...wear.keys()])],
    rows = ids.map((id) => {
      const own = assets.filter((x) => x.machine_id === id),
        main = own.find((x) => !x.parent_id),
        r = earned.get(id),
        sheets = costSheets(s, { machineId: id, from, to }),
        earnedPaise = r?.revenuePaise ?? 0,
        depreciationPaise = wear.get(id) ?? 0,
        operatorPaise = sum(sheets, (x) => x.operator_paise),
        repairsPaise = sum(sheets, (x) => x.repairs_paise),
        costPaise = depreciationPaise + operatorPaise + repairsPaise,
        bookPaise = main ? sum(own, (x) => bookOn(s, x, days.to).bookPaise) : null,
        resultPaise = earnedPaise - costPaise,
        worked = new Set(
          sheets.filter((x) => x.hours_milli > 0).map((x) => x.month),
        );
      return {
        machine: placeOf(s, id),
        project: s.find("plant_machines", id).project_id,
        asset: main ? { id: main.id, number: main.number } : null,
        quantityMilli: r?.quantityMilli ?? 0,
        meter: r?.meter ?? "HOUR",
        earnedPaise,
        depreciationPaise,
        operatorPaise,
        repairsPaise,
        costPaise,
        resultPaise,
        bookPaise,
        returnBp:
          bookPaise > 0 ? Math.round((resultPaise * 10000) / bookPaise) : null,
        // A month without hours in an approved cost sheet.
        idle: all.filter((m) => !worked.has(m)),
        waits: r?.open ?? 0,
      };
    });
  return {
    from,
    to,
    newest,
    rows: rows.sort((x, y) => y.earnedPaise - x.earnedPaise || x.machine.code.localeCompare(y.machine.code)),
    // A month of depreciation that nobody confirmed makes a return too good.
    openMonths: all.filter((m) => m <= newest && !confirmed(s, m)),
    totals: {
      earnedPaise: sum(rows, (r) => r.earnedPaise),
      costPaise: sum(rows, (r) => r.costPaise),
      resultPaise: sum(rows, (r) => r.resultPaise),
    },
  };
}
// ---------- the two books side by side ----------
/** GET /fin/assets/tax: the blocks of a year, each with its machines, and the
 * lives and rates behind them. */
export function taxPage(deps, a, q = {}) {
  const g = pageScope(deps, a),
    { s } = g,
    now = today(deps),
    year = yearIn(q.year, now),
    end = yearDays(year)[1];
  check(g.company, 403, "These figures are of the whole company");
  check(optionValue(s, registerOption).on, 404, "Page unavailable");
  const blocks = taxYear(s, year).map((b) => {
      const rows = b.rows.map((r) => {
          const x = s.find("fin_assets", r.id),
            cls = classOn(s, x.class_code, end < now ? end : now),
            book = bookOn(s, x, end),
            first = bookOn(s, x, offset(yearDays(year)[0], -1));
          return {
            ...r,
            number: x.number,
            name: x.name,
            machine: placeOf(s, x.machine_id)?.code ?? null,
            costPaise: x.cost_paise,
            lifeMonths: cls?.life_months ?? null,
            residualBp: cls?.residual_bp ?? null,
            method: cls?.method ?? null,
            bookYearPaise: book.wearPaise - Math.max(first.wearPaise, x.opening_wear_paise),
            wearPaise: book.wearPaise,
            bookPaise: r.out ? 0 : book.bookPaise,
          };
        }),
        bookPaise = sum(rows, (r) => r.bookPaise);
      return {
        ...b,
        rows,
        bookPaise,
        // What the opening value holds and the register does not name by machine.
        rest: {
          openingPaise: b.openingPaise - sum(rows, (r) => r.openingPaise),
          depreciationPaise: b.depreciationPaise - sum(rows, (r) => r.depreciationPaise),
          closingPaise: b.closingPaise - sum(rows, (r) => r.closingPaise),
        },
        // Like with like: the machines that the register names, in both books.
        differencePaise: bookPaise - sum(rows, (r) => r.closingPaise),
      };
    }),
    waits = (kind) =>
      waitingItems(s, kind).map((w) => ({ key: w.key, reference: w.reference }));
  return {
    year,
    yearName: yearName(year),
    years: Array.from({ length: 3 }, (_, i) => yearOf(now) - i),
    day: end,
    blocks,
    classes: classRows(s).map(([r, ...older]) => ({
      code: r.code,
      name: r.name,
      method: r.method,
      lifeMonths: r.life_months,
      residualBp: r.residual_bp,
      secondShiftBp: r.second_shift_bp,
      assetAccount: r.asset_account,
      wearAccount: r.wear_account,
      costAccount: r.cost_account,
      taxBlock: r.tax_block ?? "",
      effectiveFrom: r.effective_from,
      confirmed: !!r.confirmed,
      state: r.state,
      older: older.length,
    })),
    rates: blockRows(s).map(([r, ...older]) => ({
      code: r.code,
      name: r.name,
      rateBp: r.rate_bp,
      additionalBp: r.additional_bp,
      shortDays: r.short_days,
      shortBp: r.short_bp,
      effectiveFrom: r.effective_from,
      confirmed: !!r.confirmed,
      state: r.state,
      older: older.length,
      opening: ((x) => x && { year: x.year, amountPaise: x.amount_paise })(
        openingOf(s, r.code),
      ),
    })),
    waiting: [...waits("ASSET_CLASS"), ...waits("TAX_BLOCK"), ...waits("TAX_OPENING")],
    accounts: s.all(
      "SELECT code,name,kind FROM fin_accounts WHERE company_id=? AND level='ACCOUNT' AND state='ACTIVE' AND kind IN ('ASSET','EXPENSE') AND deleted_at IS NULL ORDER BY code",
      s.c,
    ),
    canPropose: can(a, "fin.change.create") && can(a, settingsRight),
  };
}
/** GET /fin/assets/choices: what the forms offer for a project. */
export function assetChoices(deps, a, q = {}) {
  const g = pageScope(deps, a, {}, assetsCreate),
    { s } = g,
    now = today(deps),
    project = q.projectId && q.projectId !== "all" ? String(q.projectId) : g.projects[0].code;
  check(
    g.projects.some((p) => p.code === project),
    403,
    "Project access denied",
  );
  return {
    project,
    projects: g.projects.map((p) => ({ ...p, machines: freeMachines(s, p.code) })),
    classes: classRows(s).flatMap(([r]) =>
      classOn(s, r.code, now) ? [{ code: r.code, name: r.name }] : [],
    ),
    sources: sources(s, project, String(q.q ?? "").trim().slice(0, 80)),
    parents: s.all(
      "SELECT id,number,name FROM fin_assets WHERE company_id=? AND project_id=? AND state='ACTIVE' AND parent_id IS NULL AND deleted_at IS NULL ORDER BY number",
      s.c,
      project,
    ),
    partners: s.all(
      "SELECT code,name FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL ORDER BY name",
      s.c,
    ),
    gst: [...taxBook(s, project, now).current.values()]
      .filter((r) => !r.closed)
      .map((r) => ({ code: r.code, rate: r.rate }))
      .sort((x, y) => x.rate - y.rate || x.code.localeCompare(y.code)),
    // A year of its own starts on this day.
    yearStart: yearDays(yearOf(now))[0],
    canConfirm: can(a, assetsConfirm),
  };
}
