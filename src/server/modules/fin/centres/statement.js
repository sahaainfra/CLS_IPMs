import {
  machineOption,
  monthDays,
  yearStart,
} from "../../../../shared/finCentres.js";
import { can } from "../../../platform/authz/index.js";
import { distribute } from "../../../../client/modules/bud/saleByWbs.js";
import { current, phases } from "../../bud/service.js";
import { ledger } from "../../bud/ledger.js";
import { check } from "../../eng/validators.js";
import { optionValue } from "../options.js";
import { salaryFree } from "../salary.js";
import { centreScope, chosenProjects, period } from "./access.js";
import { chargesOf, costSheets, sheetCost } from "./machines.js";
import { centreAccounts, centreCodes } from "./places.js";
// The centres read from the books, line by line of the journal, and beside them
// the budget of the same cost codes. Nothing is kept twice.
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
/** Income and cost of the centres in a period, each group with its places. A
 * reversal counts and takes back what it reverses. */
const booked = (s, column, codes, { from, to }) =>
  s.all(
    `SELECT l.${column} centre,l.wbs_code wbs,l.cost_code costCode,l.department,l.machine_id machine,a.code account,a.name accountName,a.kind,(j.module='pay') pay,
      sum(CASE a.kind WHEN 'INCOME' THEN l.credit_paise-l.debit_paise ELSE l.debit_paise-l.credit_paise END) paise
     FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id
     WHERE l.company_id=? AND l.${column} IN (SELECT value FROM json_each(?)) AND a.kind IN ('INCOME','EXPENSE') AND j.posting_date BETWEEN ? AND ?
     GROUP BY 1,2,3,4,5,6,9`,
    s.c,
    JSON.stringify(codes),
    from,
    to,
  );
const costCodes = (s) =>
  new Map(
    s
      .all(
        "SELECT c.code,c.name,coalesce(p.name,h.name) head,coalesce(p.cost_class,h.cost_class) class FROM fin_cost_codes c JOIN fin_cost_heads h ON h.id=c.head_id LEFT JOIN fin_cost_heads p ON p.id=h.parent_id WHERE c.company_id=? AND c.deleted_at IS NULL",
        s.c,
      )
      .map((r) => [r.code, r]),
  );
// The budget of a project as Step 12 keeps it, by one grouping.
const budgetOf = (g, projectId, by) =>
  ledger({ ...g, projectId }, { by, module: "fin" });
const monthBudget = (g, projectId, month) => {
  const own = { ...g, projectId },
    d = current(own);
  return d
    ? sum(
        phases(own, d).filter((r) => r.month === month),
        "cost_paise",
      )
    : null;
};
/** The yearly budget of each department of the head office, in force. */
function departments(s, day) {
  const [y, m] = day.split("-").map(Number),
    start = m > 3 ? y : y - 1,
    year = start + "-" + String((start + 1) % 100).padStart(2, "0"),
    doc = s
      .all(
        "SELECT payload FROM bud_documents WHERE company_id=? AND kind='DEPARTMENT' AND state='APPROVED' AND deleted_at IS NULL ORDER BY updated_at DESC,rowid DESC",
        s.c,
      )
      .map((r) => JSON.parse(r.payload))
      .find((r) => r.year === year);
  return new Map(doc?.departments.map((r) => [r.name, r.amountPaise]));
}
// An even twelfth of the year, as the budget of the departments shows it.
const monthsOfYear = (paise) => distribute(paise, Array(12).fill(1));
const monthIndex = (month) => (Number(month.slice(5)) + 8) % 12;
const word = (budget, used) =>
  budget == null
    ? null
    : !budget
      ? used > 0
        ? "Not in the approved budget"
        : null
      : used > budget
        ? "Over budget"
        : used * 10 >= budget * 9
          ? "Close to budget"
          : "Within budget";
// ---------- the tree ----------
export function costCentres(deps, a, q = {}) {
  const g = centreScope(deps, a),
    { s } = g,
    projects = chosenProjects(g, q.projectId),
    days = period(deps, q.month ? { month: q.month } : {}),
    month = days.from.slice(0, 7),
    codes = costCodes(s),
    lines = booked(
      s,
      "profit_centre",
      projects.flatMap((p) => [p.code, centreCodes.plant(p.code)]),
      days,
    ).filter((l) => l.kind === "EXPENSE");
  const rows = projects.map((p) => {
    const own = lines.filter((l) => l.centre === p.code),
      names = new Map(
        s
          .all(
            "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
            s.c,
            p.code,
          )
          .map((w) => [w.code, w.name]),
      ),
      works = new Map(),
      place = (wbs, costCode) => {
        const key = wbs ?? "";
        if (!works.has(key)) works.set(key, new Map());
        const kept = works.get(key),
          code = costCode ?? "";
        if (!kept.has(code))
          kept.set(code, { monthPaise: 0, budgetPaise: 0, usedPaise: 0 });
        return kept.get(code);
      };
    const none = (v) => (v === "Unallocated" ? null : v);
    for (const r of budgetOf(g, p.code, "wbs_cost_code")) {
      const [wbs, code] = r.code.split(" · ").map(none),
        x = place(wbs, code);
      x.budgetPaise += r.budget;
      x.usedPaise += r.used;
    }
    // A cost without a work has no code beside it for a person who may not see
    // salaries: the whole of the project shows it.
    for (const l of own)
      place(l.wbs, l.wbs ? l.costCode : null).monthPaise += l.paise;
    const figures = (list) => ({
        monthPaise: sum(list, "monthPaise"),
        budgetPaise: sum(list, "budgetPaise"),
        usedPaise: sum(list, "usedPaise"),
      }),
      told = (f) => ({
        ...f,
        variancePaise: f.budgetPaise - f.usedPaise,
        word: word(f.budgetPaise, f.usedPaise),
      });
    return {
      id: p.code,
      kind: "PROJECT",
      name: p.name,
      ...told(figures([...works.values()].flatMap((m) => [...m.values()]))),
      monthBudgetPaise: monthBudget(g, p.code, month),
      works: [...works]
        .sort(([x], [y]) => (!x) - (!y) || x.localeCompare(y))
        .map(([wbs, list]) => ({
          code: wbs || null,
          name: names.get(wbs) ?? null,
          ...told(figures([...list.values()])),
          codes: [...list]
            .filter(
              ([code, f]) =>
                code || (wbs && (f.monthPaise || f.budgetPaise || f.usedPaise)),
            )
            .sort(([x], [y]) => (!x) - (!y) || x.localeCompare(y))
            .map(([code, f]) => ({
              code: code || null,
              name: codes.get(code)?.name ?? null,
              ...told(f),
            })),
        })),
    };
  });
  const plants = projects
    .map((p) => {
      const list = lines.filter((l) => l.centre === centreCodes.plant(p.code));
      return (
        list.length && {
          id: centreCodes.plant(p.code),
          kind: "PLANT",
          name: p.name,
          monthPaise: sum(list, "paise"),
        }
      );
    })
    .filter(Boolean);
  return {
    month,
    projects: g.projects.map(({ code, name }) => ({ code, name })),
    rows,
    plants,
    office:
      g.office && (!q.projectId || q.projectId === "all")
        ? officeRows(s, days, month)
        : null,
  };
}
function officeRows(s, days, month) {
  const year = { from: yearStart(days.to), to: days.to },
    // What was shared with the projects is no cost of a department.
    { shared } = centreAccounts(s),
    cost = (range) =>
      booked(s, "profit_centre", [centreCodes.office()], range).filter(
        (l) => l.kind === "EXPENSE" && l.account !== shared,
      ),
    now = cost(days),
    all = cost(year),
    budget = departments(s, days.to),
    names = new Set([...budget.keys(), ...all.map((l) => l.department ?? "")]),
    index = monthIndex(month);
  return [...names].sort().map((name) => {
    const of = (list) =>
        sum(
          list.filter((l) => (l.department ?? "") === name),
          "paise",
        ),
      parts = budget.has(name) ? monthsOfYear(budget.get(name)) : null,
      usedPaise = of(all),
      // The budget from April to the month, against the cost of the same months.
      budgetPaise = parts ? sum(parts.slice(0, index + 1).map((n) => ({ n })), "n") : null;
    return {
      id: centreCodes.office(name),
      kind: "HEAD_OFFICE",
      name: name || null,
      monthPaise: of(now),
      monthBudgetPaise: parts?.[index] ?? null,
      budgetPaise,
      usedPaise,
      variancePaise: budgetPaise == null ? null : budgetPaise - usedPaise,
      word: word(budgetPaise, usedPaise),
    };
  });
}
// ---------- the profit centres ----------
const result = (revenuePaise, costPaise, sharePaise = 0) => {
  const resultPaise = revenuePaise - costPaise - sharePaise;
  return {
    revenuePaise,
    costPaise,
    sharePaise,
    resultPaise,
    marginBp: revenuePaise
      ? Math.round((resultPaise * 10000) / revenuePaise)
      : null,
  };
};
const income = (list) => list.filter((l) => l.kind === "INCOME"),
  expense = (list) => list.filter((l) => l.kind === "EXPENSE");
const projectResult = (list, share) =>
  result(
    sum(income(list), "paise"),
    sum(
      expense(list).filter((l) => l.account !== share),
      "paise",
    ),
    sum(
      list.filter((l) => l.account === share),
      "paise",
    ),
  );
const months = ({ from, to }) => ({
  from: from.slice(0, 7),
  to: to.slice(0, 7),
});
// A machine earns what the books charged for it. Its cost is the approved sheet
// of the month: the books have no wear and no operator by machine yet.
function machineResult(s, m, days, list) {
  const charges = chargesOf(s, { machineId: m.id, ...months(days) }),
    sheets = costSheets(s, { machineId: m.id, ...months(days) }),
    earned = -sum(list, "paise") || 0,
    charged = new Set(charges.map((r) => r.sheet_id)),
    // A month that is not charged yet has no result: its cost waits with it.
    counted = sheets.filter((r) => charged.has(r.id));
  return {
    ...result(earned, sum(counted.map((r) => ({ n: sheetCost(r) ?? 0 })), "n")),
    quantityMilli: sum(charges, "quantity_milli"),
    meter: charges[0]?.meter ?? sheets[0]?.meter ?? "HOUR",
    // Months without a rate before them, and the month that still runs.
    open: sheets.length - counted.length,
  };
}
const ownMachines = (s, projects) => {
  const seen = new Set(projects.map((p) => p.code));
  return s
    .all(
      `SELECT m.id,m.code,m.name,m.site_tag,m.project_id FROM plant_machines m WHERE m.company_id=? AND m.hired=0 AND m.deleted_at IS NULL
       AND (EXISTS(SELECT 1 FROM plant_actions a WHERE a.machine_id=m.id AND a.kind='owning-cost' AND a.deleted_at IS NULL)) ORDER BY m.project_id,m.code`,
      s.c,
    )
    .filter((m) => seen.has(m.project_id));
};
const machineLine = (s, m, days, lines, A) => ({
  id: centreCodes.machine(m.code),
  kind: "MACHINE",
  name: m.name + " " + m.site_tag,
  code: m.code,
  project: m.project_id,
  ...machineResult(
    s,
    m,
    days,
    lines.filter(
      (l) =>
        l.centre === centreCodes.machine(m.code) &&
        l.account === A.machineRecovery,
    ),
  ),
});
/** The own machines of some projects with what each earned and cost. */
export function machineResults(s, projects, days) {
  const list = ownMachines(s, projects),
    A = centreAccounts(s),
    lines = booked(
      s,
      "profit_centre",
      list.map((m) => centreCodes.machine(m.code)),
      days,
    );
  return list
    .map((m) => ({ machineId: m.id, ...machineLine(s, m, days, lines, A) }))
    .filter((m) => m.costPaise || m.revenuePaise || m.open);
}
export function profitCentres(deps, a, q = {}) {
  const g = centreScope(deps, a),
    { s } = g,
    projects = chosenProjects(g, q.projectId),
    days = period(deps, q),
    A = centreAccounts(s),
    machines = ownMachines(s, projects),
    office = g.office && (!q.projectId || q.projectId === "all"),
    lines = booked(
      s,
      "profit_centre",
      [
        ...projects.flatMap((p) => [p.code, centreCodes.plant(p.code)]),
        ...machines.map((m) => centreCodes.machine(m.code)),
        ...(office ? [centreCodes.office()] : []),
      ],
      days,
    ),
    of = (id) => lines.filter((l) => l.centre === id);
  return {
    ...days,
    projects: projects.map((p) => ({
      id: p.code,
      kind: "PROJECT",
      name: p.name,
      ...projectResult(of(p.code), A.share),
    })),
    machines: machines
      .map((m) => machineLine(s, m, days, lines, A))
      .filter((m) => m.costPaise || m.revenuePaise || m.open),
    machineOption: projects.some(
      (p) => optionValue(s, machineOption, { projectId: p.code }).on,
    ),
    plants: projects
      .map((p) => {
        const list = of(centreCodes.plant(p.code));
        return (
          list.length && {
            id: centreCodes.plant(p.code),
            kind: "PLANT",
            name: p.name,
            ...plantResult(list, A),
          }
        );
      })
      .filter(Boolean),
    office: office
      ? {
          id: centreCodes.office(),
          kind: "HEAD_OFFICE",
          ...officeResult(of(centreCodes.office()), A),
        }
      : null,
  };
}
// Concrete that was charged to the works against what the plant used.
const plantResult = (list, A) =>
  result(
    -sum(
      list.filter((l) => l.account === A.plantRecovery),
      "paise",
    ) || 0,
    sum(
      list.filter((l) => l.account !== A.plantRecovery),
      "paise",
    ),
  );
// The other income of the company, its own cost, and what the projects took.
const officeResult = (list, A) =>
  result(
    sum(income(list), "paise"),
    sum(
      expense(list).filter((l) => l.account !== A.shared),
      "paise",
    ),
    sum(
      list.filter((l) => l.account === A.shared),
      "paise",
    ),
  );
// ---------- one centre ----------
function centre(g, id) {
  const { s } = g,
    text = String(id),
    mine = (projectId) => {
      const p = g.projects.find((x) => x.code === projectId);
      check(p, 403, "Project access denied");
      return p;
    },
    [kind, ...rest] = text.split("."),
    tail = rest.join(".");
  const project = s.one(
    "SELECT code FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
    s.c,
    text,
  );
  if (project) return { kind: "PROJECT", project: mine(project.code) };
  if (kind === "RMC" && tail) return { kind: "PLANT", project: mine(tail) };
  if (kind === "EQ" && tail) {
    const machine = s.one(
      "SELECT * FROM plant_machines WHERE company_id=? AND code=? AND hired=0 AND deleted_at IS NULL",
      s.c,
      tail,
    );
    check(machine, 404, "Centre not found");
    return { kind: "MACHINE", machine, project: mine(machine.project_id) };
  }
  check(kind === "HO", 404, "Centre not found");
  check(g.office, 403, "The head office is not open to you");
  return { kind: "HEAD_OFFICE", department: tail || null };
}
/** Revenue, cost by head and code, the share of the head office and the result
 * of one centre, and the budget of the same codes for a project. */
export function centreStatement(deps, a, id, q = {}) {
  const g = centreScope(deps, a),
    { s } = g,
    days = period(deps, q),
    c = centre(g, id),
    A = centreAccounts(s),
    office = c.kind === "HEAD_OFFICE",
    code = c.department
      ? centreCodes.office(c.department)
      : c.kind === "MACHINE"
        ? centreCodes.machine(c.machine.code)
        : c.kind === "PLANT"
          ? centreCodes.plant(c.project.code)
          : office
            ? centreCodes.office()
            : c.project.code,
    lines = booked(
      s,
      c.department ? "cost_centre" : "profit_centre",
      [code],
      days,
    ),
    base = {
      id: code,
      kind: c.kind,
      name: office
        ? c.department
        : c.kind === "MACHINE"
          ? c.machine.name + " " + c.machine.site_tag
          : c.project.name,
      project: c.project?.code ?? null,
      ...days,
    };
  if (c.kind === "MACHINE") {
    const own = lines.filter((l) => l.account === A.machineRecovery),
      sheets = costSheets(s, { machineId: c.machine.id, ...months(days) }),
      charges = new Map(
        chargesOf(s, { machineId: c.machine.id, ...months(days) }).map((r) => [
          r.sheet_id,
          r,
        ]),
      );
    return {
      ...base,
      ...machineResult(s, c.machine, days, own),
      // What the bills of repairs say, beside the repairs of the sheets.
      repairsBookedPaise: sum(
        lines.filter((l) => l.account === A.machineCost),
        "paise",
      ),
      months: sheets.map((r) => ({
        month: r.month,
        number: r.number,
        meter: r.meter,
        quantityMilli: r.hours_milli,
        ratePaise: charges.get(r.id)?.rate_paise ?? null,
        chargedPaise: charges.get(r.id)?.amount_paise ?? null,
        owningPaise: r.owning_paise,
        operatorPaise: r.operator_paise,
        repairsPaise: r.repairs_paise,
        costPaise: sheetCost(r),
      })),
    };
  }
  const figures =
    c.kind === "PLANT"
      ? plantResult(lines, A)
      : office
        ? officeResult(lines, A)
        : projectResult(lines, A.share);
  return {
    ...base,
    ...figures,
    revenue: [...Map.groupBy(income(lines), (l) => l.account)].map(
      ([account, list]) => ({
        account,
        name: list[0].accountName,
        paise: sum(list, "paise"),
      }),
    ),
    ...costRows(g, c, lines, A),
  };
}
function costRows(g, c, lines, A) {
  const { s, actor } = g,
    names = costCodes(s),
    free = salaryFree(actor, "pay", c.project?.code),
    hidden = "Other cost",
    own = expense(lines).filter(
      (l) => ![A.share, A.shared, A.plantRecovery].includes(l.account),
    ),
    // Salaries stay in the total. Who may not see them finds them in one row
    // with every other cost that has no code.
    keyOf = (l) => l.costCode ?? (free ? "@" + l.account : "@"),
    groups = Map.groupBy(own, keyOf),
    budget =
      c.kind === "PROJECT"
        ? new Map(
            budgetOf(g, c.project.code, "cost_code").map((r) => [r.code, r]),
          )
        : new Map(),
    keys = new Set([
      ...groups.keys(),
      ...[...budget.keys()].map((k) => (k === "Unallocated" ? "@" + k : k)),
    ]),
    rows = [...keys].map((key) => {
      const list = groups.get(key) ?? [],
        plain = key.startsWith("@"),
        r = budget.get(plain ? key.slice(1) : key),
        code = names.get(key);
      return {
        code: plain ? null : key,
        name: plain
          ? key === "@Unallocated"
            ? "Without a cost code"
            : free
              ? (list[0]?.accountName ?? "")
              : hidden
          : (code?.name ?? key),
        head: plain ? "Without a cost code" : (code?.head ?? null),
        paise: sum(list, "paise"),
        ...(r && {
          budgetPaise: r.budget,
          committedPaise: r.committed,
          actualPaise: r.actual,
          balancePaise: r.balance,
          variancePaise: r.variance,
          word: r.status,
        }),
      };
    });
  // The project budgets its share of the head office under a head office code.
  const forShare = (r) => names.get(r.code)?.class === "HEAD_OFFICE" && !r.paise,
    shareBudget = rows.filter(forShare);
  return {
    shareBudgetPaise:
      c.kind === "PROJECT" ? sum(shareBudget.filter((r) => r.budgetPaise), "budgetPaise") : null,
    costs: rows
      .filter((r) => c.kind !== "PROJECT" || !forShare(r))
      .filter((r) => r.paise || r.budgetPaise || r.actualPaise || r.committedPaise)
      .sort(
        (x, y) =>
          (!x.code) - (!y.code) ||
          (x.head ?? "").localeCompare(y.head ?? "") ||
          String(x.code ?? x.name).localeCompare(String(y.code ?? y.name)),
      ),
  };
}
