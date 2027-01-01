import { list } from "../proj/commercial.js";
import { check } from "../eng/validators.js";
import { taxBook } from "../mdm/tax.js";
import { offset, today } from "../updates/store.js";
import { monthDays, yearStart } from "../../../shared/finCentres.js";
import {
  inputCredit,
  netGst,
  billingMargins,
  marginWaterfall,
} from "../../../client/modules/bud/saleGst.js";
import {
  marginByWbs,
  withGst,
  percent,
  distribute,
} from "../../../client/modules/bud/saleByWbs.js";
import {
  resourceGroup,
  wbsRef,
  total,
} from "../../../client/modules/bud/budgetSplit.js";
export function financials(g, d, m) {
  const info = JSON.parse(d.payload),
    contract = list(g, "proj_contracts")[0];
  const terms = JSON.parse(contract?.terms || "{}");
  const tds = Object.values(terms)
    .flat()
    .find((x) => x?.item === "GST TDS");
  const rates = Object.fromEntries(
    [...taxBook(g.s, g.projectId, info.taxDay || today(g.deps)).current]
      .filter(([, v]) => !v.closed)
      .map(([k, v]) => [k, v.rate]),
  );
  const credit = inputCredit(m.lines, list(g, "mdm_items"), rates);
  const runs = g.s
    .all(
      "SELECT payload FROM bud_documents WHERE company_id=? AND kind='RUN' AND state='APPROVED' AND deleted_at IS NULL",
      g.s.c,
    )
    .flatMap((x) => JSON.parse(x.payload).shares)
    .filter((x) => x.projectId === g.projectId);
  const waterfall = marginWaterfall(
    info,
    m,
    {
      gstPct: contract?.gst_bp == null ? null : contract.gst_bp / 100,
      tdsPct: Number(tds?.Percent || 0),
    },
    runs.length ? runs.reduce((a, r) => a + r.amount, 0) : null,
  );
  return {
    ...m,
    ...waterfall,
    credit,
    net: netGst(waterfall.gst, credit.total),
    word: m.warning
      ? "Below target"
      : m.marginPct - m.targetPct < 0.5
        ? "Near target"
        : "Above target",
    message: m.warning ? "Above margin limit · review the cost budget" : "",
    parts: billingMargins(
      list(g, "proj_payment_parts"),
      list(g, "proj_payment_stages"),
      m,
    ),
  };
}
export function views(g, m, by) {
  const key = {
    wbs: wbsRef,
    cost_head: resourceGroup,
    cost_code: (l) => l.cost_code,
    resource: (l) => l.resource,
    work_package: (l) => l.billing_part || "Unassigned",
    control_account: (l) =>
      l.wbs_code?.split(".").slice(0, 2).join(".") || "Unassigned",
  };
  check(Object.hasOwn(key, by), 422, "Choose a view");
  const groups = Object.groupBy(m.lines, key[by]);
  const costs = Object.create(null),
    sales = Object.create(null);
  for (const [k, lines] of Object.entries(groups)) {
    costs[k] = total(lines);
    sales[k] = lines.reduce((s, l) => s + l.sale_paise, 0);
  }
  const tree = marginByWbs(costs, sales, m.targetPct);
  const nodes = list(g, "proj_wbs");
  return {
    total: m.costPaise,
    rows: Object.entries(groups).map(([code, lines]) => ({
      ...tree[code],
      name: nodes.find((n) => n.code === code)?.name || code,
      gross: withGst(sales[code], m.gstPct),
      share: percent(costs[code], m.costPaise),
      adjusted: lines.some((l) => l.amount_paise !== l.generated_paise),
    })),
    tree,
  };
}
// The basis of a month: the turnover of the books from April to that month, or
// one share for each project that has work in it.
const monthly = {
  TURNOVER: (g, p, [, last]) =>
    Math.max(
      0,
      g.s.one(
        `SELECT coalesce(sum(l.credit_paise-l.debit_paise),0) n FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id
         WHERE l.company_id=? AND l.profit_centre=? AND a.kind='INCOME' AND j.posting_date BETWEEN ? AND ?`,
        g.s.c,
        p.code,
        yearStart(last),
        last,
      ).n,
    ),
  MONTHS: (_g, p, [first, last]) =>
    +((!p.start_date || p.start_date <= last) &&
      (!p.end_date || p.end_date >= first)),
};
export function sharesOf(g, amount, rule, month = null) {
  const basis = monthly[rule.method],
    days = monthDays(
      month ?? offset(today(g.deps).slice(0, 7) + "-01", -1).slice(0, 7),
    ),
    projects = g.projects.map((p) => ({
      projectId: p.code,
      value: basis ? basis(g, p, days) : p.value_paise,
    }));
  const weights = projects.map((p) => {
    if (rule.method === "FIXED") return rule.weights[p.projectId] || 0;
    if (rule.method !== "DIRECT") return p.value;
    const scope = { ...g, projectId: p.projectId };
    const budget = list(scope, "bud_documents").find(
      (d) => d.kind === "BUDGET" && d.state === "APPROVED",
    );
    return total(
      list(scope, "bud_lines").filter(
        (l) =>
          l.budget_id === budget?.id &&
          !["OVERHEAD", "RESERVE", "CONTINGENCY"].includes(l.category),
      ),
    );
  });
  // A rule is shown before its first month. A run needs its basis.
  check(
    weights.some((v) => v > 0) || (basis && !month),
    422,
    "Allocation needs a positive basis",
  );
  const values = distribute(amount, weights),
    bps = distribute(10000, weights);
  return projects.map((p, i) => ({
    projectId: p.projectId,
    amount: values[i],
    pct: bps[i] / 100,
  }));
}
