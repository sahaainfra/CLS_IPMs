import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { today } from "../updates/store.js";
import { list, permitted, paymentTerms } from "./commercial.js";
import { projectData } from "./setup.js";
import { register } from "./milestones.js";
import { plus } from "../../../client/modules/proj/contractTerms.js";
const sum = (rows, key = "amount_paise") =>
  rows.reduce((n, r) => n + r[key], 0);
export const groups = [
  "Suppliers",
  "Subcontractors",
  "Wages and salaries",
  "Machinery hire and diesel",
  "Other",
];
export function trialBalance(rows) {
  return groups.map((name) => {
    const heads = rows.filter(
      (r) =>
        (groups.includes(r.account_group) ? r.account_group : "Other") === name,
    );
    return {
      name,
      amountPaise: sum(heads),
      heads: [...new Set(heads.map((r) => r.account_head))],
    };
  });
}
function range(g, q) {
  const now = today(g.deps),
    period = q.period || "todate";
  check(["month", "fy", "todate"].includes(period), 422, "Choose a period");
  const from =
    q.from ||
    (period === "month"
      ? now.slice(0, 7) + "-01"
      : period === "fy"
        ? Number(now.slice(0, 4)) - (now.slice(5, 7) < "04" ? 1 : 0) + "-04-01"
        : "1900-01-01");
  const to = q.to || now;
  check(
    date(from) && date(to) && from <= to && (!q.by || q.by === "month"),
    422,
    "Check the date range",
  );
  return { from, to, period };
}
export function money(g, q = {}, action = "money") {
  const p = projectData(g),
    projectId = g.projectId;
  const { from, to, period } = range(g, q);
  const inPeriod = (r) => r.posted_on >= from && r.posted_on <= to;
  const paid = list(g, "fin_payments"),
    receipts = list(g, "fin_receipts");
  const advances = list(g, "bill_advances").filter((r) => r.received_on <= to);
  const bills = list(g, "bill_client_bills").filter((r) => r.posted_on <= to);
  const deductions = list(g, "bill_deductions").filter((r) =>
    bills.some((b) => b.id === r.bill_id),
  );
  if (action === "retention")
    check(
      !q.partyType || ["CLIENT", "SUBCONTRACTOR"].includes(q.partyType),
      422,
      "Choose party type",
    );
  const retention = deductions.filter((r) => r.kind === "Retention");
  // What the client gave back of the retention and the deposit (ERP-140).
  const released = (kinds) =>
    g.s.one(
      "SELECT coalesce(sum(released_paise),0) n FROM bill_security_requests WHERE company_id=? AND project_id=? AND kind IN (SELECT value FROM json_each(?)) AND state IN ('RELEASED','CLOSED') AND answered_on<=? AND deleted_at IS NULL",
      g.s.c,
      projectId,
      JSON.stringify(kinds),
      to,
    ).n;
  const rows = {
    receipts: receipts.filter(inPeriod),
    payments: paid.filter(inPeriod),
    advances,
    retention: retention.filter(
      (r) => !q.partyType || q.partyType === r.party_type,
    ),
  }[action];
  if (rows) return { rows };
  const trial = trialBalance(paid.filter(inPeriod));
  if (action === "balance")
    return {
      from,
      to,
      rows:
        q.by === "month"
          ? [
              ...new Set(
                paid.filter(inPeriod).map((r) => r.posted_on.slice(0, 7)),
              ),
            ]
              .sort()
              .map((month) => ({
                month,
                groups: trialBalance(
                  paid.filter(
                    (r) => inPeriod(r) && r.posted_on.startsWith(month),
                  ),
                ),
              }))
          : trial,
    };
  const can = (k) => permitted(g, k);
  const ledger = can("fin.project_ledger.view"),
    bill = can("bill.control_tower.view"),
    adv = can("bill.advance.view"),
    hold = can("bill.retention.view");
  const entries = can("fin.pl.view")
    ? list(g, "fin_project_ledger").filter(inPeriod)
    : [];
  const revenuePaise = sum(entries.filter((r) => r.kind === "REVENUE")),
    costPaise = sum(entries.filter((r) => r.kind === "COST"));
  const pl = can("fin.pl.view")
    ? {
        revenuePaise,
        costPaise,
        grossProfitPaise: revenuePaise - costPaise,
        hint: entries.length ? "" : "Comes with Finance",
      }
    : null;
  if (action === "pl") return pl;
  const received = advances.filter((r) => r.direction === "received");
  const newAdv = received.filter((r) => r.received_on >= from);
  const billedPaise = sum(bills.filter(inPeriod)),
    collectedPaise = sum(receipts.filter(inPeriod)),
    paidPaise = sum(paid.filter(inPeriod));
  const receivedPaise = bill && adv ? collectedPaise + sum(newAdv) : null;
  const netPaise =
    receivedPaise == null || !ledger ? null : receivedPaise - paidPaise;
  const recovered = sum(
    received.filter((r) => r.balance_on <= to),
    "recovered_paise",
  );
  const terms = p && can("proj.baseline_pack.view") ? paymentTerms(g, p) : null;
  const term = (k) => terms?.items.find((r) => r.title === k);
  const withheld =
    p && bill
      ? register(g, p)
          .rows.filter((m) => m.toWithholdPaise || m.money.withheldPaise)
          .map((m) => ({
            code: m.code,
            toWithholdPaise: m.toWithholdPaise,
            ...m.money,
            release: m.release,
          }))
      : [];
  const deducted = (kind) => {
    const rows = deductions.filter((r) => r.kind === kind);
    return rows.length ? sum(rows) : null;
  };
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = plus(to.slice(0, 7) + "-01", i - 11).slice(0, 7);
    const pick = (r) => r.posted_on.startsWith(month) && r.posted_on <= to;
    return {
      month,
      receivedPaise:
        bill && adv
          ? sum(receipts.filter(pick)) +
            sum(received.filter((r) => r.received_on.startsWith(month)))
          : null,
      paidPaise: ledger ? sum(paid.filter(pick)) : null,
    };
  });
  const contractPaise = p?.contract.valuePaise || g.projects[0].value_paise;
  const duePaise = bill
    ? sum(bills) -
      sum(receipts.filter((r) => r.posted_on <= to)) -
      sum(deductions.filter((d) => d.party_type === "CLIENT")) +
      released(["RETENTION", "SECURITY"]) -
      recovered
    : null;
  return {
    projectId,
    code: projectId,
    name: g.projects[0].name,
    from,
    to,
    period,
    contractPaise,
    months,
    receivedPaise,
    duePaise,
    paidPaise: ledger ? paidPaise : null,
    netPaise,
    word:
      netPaise == null
        ? null
        : netPaise < 0
          ? "Negative"
          : netPaise > 0
            ? "Positive"
            : "Even",
    billedPaise: bill ? billedPaise : null,
    billedPct:
      bill && contractPaise
        ? Math.round((billedPaise * 10000) / contractPaise) / 100
        : null,
    collectedPaise: bill ? collectedPaise : null,
    advance: adv
      ? {
          receivedPaise: sum(newAdv),
          recoveredPaise: recovered,
          remainingPaise: sum(received) - recovered,
          givenPaise: sum(advances.filter((r) => r.direction === "given")),
        }
      : null,
    retention: hold
      ? {
          client: sum(retention.filter((r) => r.party_type === "CLIENT")) - released(["RETENTION"]),
          subcontractor: sum(
            retention.filter((r) => r.party_type === "SUBCONTRACTOR"),
          ),
          release: term("Retention")?.value?.Release,
        }
      : null,
    groups: ledger ? trial : null,
    pl,
    opening:
      ledger &&
      paid.find((r) => r.account_head === "Unallocated opening payments")
        ?.posted_on,
    hint: bill && !bills.length ? "Comes with Billing" : "",
    financeHint: ledger && !paid.length ? "Comes with Finance" : "",
    securities:
      bill && terms
        ? {
            guarantees: terms.guarantees,
            warnings: terms.warnings,
            deposit: term("Security deposit"),
            deductedPaise: deducted("Security deposit"),
            advanceGuarantee: term("Mobilisation advance")?.value?.Guarantee,
            withheld,
            minimumPaise: term("Minimum interim bill")?.amountPaise,
            deductions: (Array.isArray(term("Deductions from bills")?.value)
              ? term("Deductions from bills").value
              : []
            ).map((r) => ({
              name: r.item,
              percent: r.Percent,
              amountPaise: deducted(r.item),
            })),
          }
        : null,
    links: {
      receipts: can("fin.receipt.view"),
      payments: can("fin.payment.view"),
      retention: hold,
      advances: adv,
      pl: !!pl,
    },
  };
}
