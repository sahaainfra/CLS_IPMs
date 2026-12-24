import { can } from "../../platform/authz/index.js";
import { buildHome } from "../../platform/widgets/home.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { store, today } from "../updates/store.js";
import { current, documents, effective, mapping } from "../bud/service.js";
import { changeType, coaView, setupPath } from "../../../shared/finance.js";
import { finScope } from "./access.js";
import { listChanges } from "./changes.js";
import {
  gstSettings,
  listAccounts,
  listBankAccounts,
  listCostCodes,
  listMappings,
} from "./service.js";
const steps = ["Proposed", "Finance", "CFO", "In use"],
  budgetSteps = ["Prepare", "Check", "Approve", "Locked"];
const chipOf = {
  SUBMITTED: "Waiting",
  RETURNED: "Sent back",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Done",
  REJECTED: "Rejected",
};
const words = {
  RETURNED: "Sent back",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};
const lastRemark = (p) =>
  p.history.findLast((h) => ["return", "reject"].includes(h.action))?.remark ??
  "";
function changeRow(deps, a, c) {
  const p = workflow(deps).protocol(a, { docType: changeType, docId: c.id }),
    // A change that was sent back waits with its maker, not with an approver.
    waiting = c.state === "SUBMITTED" ? p.waitingWith : null,
    // The Accounts Manager checks for Finance. The CFO approves last.
    step = waiting?.role === "CFO" ? 2 : 1,
    back = c.state === "RETURNED" && c.own;
  return {
    id: c.id,
    kind: "change",
    // A master belongs to the company, not to the project it is filed under.
    project: null,
    docType: changeType,
    docId: c.id,
    reference: c.reference,
    title: c.title,
    status: chipOf[c.state],
    label: waiting
      ? step === 2
        ? "Waiting for CFO"
        : "Waiting for Finance"
      : back
        ? "Sent back to you"
        : words[c.state],
    owner: waiting?.names.join(", ") || c.maker,
    maker: c.maker,
    due: waiting?.dueBy ?? null,
    updatedAt: waiting?.since ?? p.history.at(-1)?.at ?? c.updatedAt,
    remark: c.state === "APPROVED" ? "" : lastRemark(p),
    withdrawReason: c.withdrawReason ?? "",
    changes: c.items.flatMap((i) =>
      i.changes.map((x) => ({ key: i.key, kind: i.kind, ...x })),
    ),
    mine: p.canAct.length > 0 || back,
    link: setupPath + "?" + new URLSearchParams({ project: "all", id: c.id }),
    stepBar: { steps, at: c.state === "APPROVED" ? 3 : waiting ? step : 0 },
  };
}
// People without the budget right see that the mapping waits, not its money.
function mappingRow(deps, a, s, d, project) {
  const open = can(a, "bud.budget.view", { projectId: project }),
    task = s.one(
      `SELECT t.role,t.created_at FROM wf_tasks t JOIN wf_instances i ON i.id=t.instance_id
 WHERE i.company_id=? AND i.doc_type='BUD_BUDGET' AND i.doc_id=? AND i.status='SUBMITTED' AND t.seq>0 AND t.action IS NULL
 AND t.deleted_at IS NULL ORDER BY t.cycle DESC,t.seq LIMIT 1`,
      s.c,
      d.id,
    ),
    p =
      open &&
      workflow(deps).protocol(a, { docType: "BUD_BUDGET", docId: d.id });
  const waiting = d.state === "SUBMITTED";
  return {
    id: d.id,
    kind: "budget",
    project,
    docType: open ? "BUD_BUDGET" : null,
    docId: d.id,
    reference: d.reference,
    title: "Budget Rev " + d.revision + " · Cost code mapping",
    status: chipOf[d.state] ?? "Done",
    label: waiting
      ? "Waiting for " + (task?.role ?? "approval")
      : (words[d.state] ?? "Approved"),
    owner:
      (waiting && task && s.role(task.role, project)?.name) ||
      s.person(d.created_by)?.name,
    maker: s.person(d.created_by)?.name,
    due: (p && p.waitingWith?.dueBy) || null,
    updatedAt: task?.created_at ?? d.updated_at,
    remark: (p && d.state !== "APPROVED" && lastRemark(p)) || "",
    withdrawReason: "",
    changes: [],
    mine: !!p && p.canAct.length > 0,
    link: open
      ? "/bud/budget?" + new URLSearchParams({ project, id: d.id })
      : setupPath + "?" + new URLSearchParams({ project, id: d.id }),
    stepBar: {
      steps: budgetSteps,
      at: waiting ? 1 : d.state === "RETURNED" ? 0 : 3,
    },
  };
}
const mappings = (docs) => docs.filter((d) => d.reason_type === mapping);
// Where the budget of one project stands on the approved cost codes.
function budgetState(docs) {
  const live = docs.find((d) => d.state === "APPROVED"),
    open = docs.find((d) =>
      ["DRAFT", "SUBMITTED", "RETURNED"].includes(d.state),
    ),
    mapped = mappings(docs);
  if (mapped.some((d) => ["APPROVED", "SUPERSEDED"].includes(d.state)))
    return ["ok", "Approved"];
  if (!live) return ["info", "No approved budget"];
  const own = mapped.find((d) => d.id === open?.id);
  if (own)
    return [
      "waiting",
      { SUBMITTED: "Waiting", RETURNED: "Sent back", DRAFT: "Draft" }[
        own.state
      ],
    ];
  if (open) return ["waiting", "Waits for Rev " + open.revision];
  return ["todo", "Not mapped"];
}
const held = ["CONTINGENCY", "RESERVE"];
// The budget by the first level cost head, after a mapping that waits.
function byHead(g, docs, codes) {
  const d = mappings(docs).find((x) => x.state === "SUBMITTED") ?? current(g);
  if (!d) return null;
  const top = new Map(
    codes.rows.map((r) => [r.code, String(r.head).split(".")[0]]),
  );
  const totals = new Map();
  for (const l of effective(g, d)) {
    const head = held.includes(l.category)
      ? "held"
      : (top.get(l.cost_code) ?? "none");
    totals.set(head, (totals.get(head) ?? 0) + l.amount_paise);
  }
  return { totals, reference: d.reference, waiting: d.state === "SUBMITTED" };
}
export function financeHome(deps, actor, projectId = "all", launch = false) {
  const s = finScope(deps, actor, coaView, "ff.mdm.p0605"),
    available = s
      .all(
        "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
        s.c,
      )
      .filter((p) => can(actor, coaView, { projectId: p.code }));
  const on = (flag) => isEnabled(deps.db, flag, deps.config.mode, s.c);
  return buildHome(actor, {
    module: "fin",
    projectId,
    deps: launch ? undefined : deps,
    sections: {
      permission: coaView,
      projects: available,
      clock: deps.clock,
      load({ projects }) {
        const groups = projects.map((p) => {
          const g = { deps, actor, s, projectId: p.code };
          return { ...p, g, docs: documents(g, "BUDGET") };
        });
        const work = [
          ...listChanges(deps, actor).rows.map((c) =>
            changeRow(deps, actor, c),
          ),
          ...groups.flatMap(({ code, docs }) =>
            mappings(docs)
              .filter((d) => d.state !== "DRAFT")
              .map((d) => mappingRow(deps, actor, s, d, code)),
          ),
        ];
        const order = ["Waiting", "Sent back", "Rejected", "Withdrawn", "Done"];
        work.sort(
          (x, y) =>
            order.indexOf(x.status) - order.indexOf(y.status) ||
            y.updatedAt.localeCompare(x.updatedAt),
        );
        const waiting = work.filter((r) => r.status === "Waiting"),
          open = (rows) => ({
            open: rows.filter((r) =>
              ["Waiting", "Sent back"].includes(r.status),
            ).length,
            late: rows.filter(
              (r) => r.status === "Waiting" && r.due && r.due < today(deps),
            ).length,
          });
        const byProject = Object.fromEntries(
          projects.map((p) => [
            p.code,
            open(work.filter((r) => r.project === p.code)),
          ]),
        );
        if (launch)
          return {
            extra: {
              byProject: {
                ...byProject,
                company: open(work.filter((r) => !r.project)),
              },
            },
          };
        const chart = listAccounts(deps, actor),
          codes = listCostCodes(deps, actor),
          accounts = chart.rows.filter((r) => r.level === "ACCOUNT").length,
          years = s.all(
            "SELECT DISTINCT year_code FROM core_financial_years WHERE company_id=? AND state='Open' AND deleted_at IS NULL AND project_id IN (SELECT value FROM json_each(?)) ORDER BY year_code",
            s.c,
            JSON.stringify(projects.map((p) => p.code)),
          );
        const year = years.map((y) => "FY " + y.year_code).join(", ") || null;
        const line = (key, label, ok, count, word) => ({
          key,
          label,
          state: ok ? "ok" : "todo",
          word: word && ok ? word : ok ? "Approved" : "Not set",
          count,
        });
        // Only the counts are shown, so the page right is enough.
        const set = (table) =>
          s.one(
            "SELECT count(*) n FROM " +
              table +
              " WHERE company_id=? AND deleted_at IS NULL",
            s.c,
          ).n;
        const terms = set("mdm_payment_terms"),
          money = set("mdm_currencies"),
          tds = set("mdm_tds_sections");
        const checklist = [
          line("accounts", "Chart of accounts", chart.counts.accounts, null),
          line(
            "dimensions",
            "Dimension rules",
            chart.rows.some((r) => Object.keys(r.dimensions).length),
            null,
          ),
          line("codes", "Cost heads and codes", codes.counts.codes, null),
          line(
            "mapping",
            "Item category mapping",
            listMappings(deps, actor).rows.length,
            null,
          ),
          ...groups.map(({ code, name, docs }) => {
            const [state, word] = budgetState(docs);
            return {
              key: "budget-" + code,
              label: "Budget lines on cost codes",
              project: name,
              state,
              word,
              count: null,
            };
          }),
          ...(on("ff.fin.p2307") && can(actor, "fin.gst_setting.view")
            ? [gstSettings(deps, actor).rows.length].map((n) =>
                line("gst", "GST registrations", n, n),
              )
            : []),
          line(
            "tds",
            "TDS sections",
            tds,
            null,
            "Confirm with the tax adviser",
          ),
          ...(on("ff.fin.p2304") && can(actor, "fin.bank.view")
            ? [listBankAccounts(deps, actor).rows.length].map((n) =>
                line("bank", "Company bank accounts", n, n),
              )
            : []),
          line("currencies", "Currencies", money, money),
          line("terms", "Payment terms", terms, terms),
          line("year", "Financial year", year, null, year + " open"),
          {
            key: "rules",
            label: "Posting rules",
            state: "info",
            word: "Step 23",
            count: null,
          },
        ];
        const heads = codes.heads.filter((h) => !h.parent),
          shown = groups.filter(({ code }) =>
            can(actor, "bud.budget.view", { projectId: code }),
          ),
          sums = shown.map(({ g, docs }) => byHead(g, docs, codes));
        const has = (key) => sums.some((x) => x?.totals.has(key));
        const bars = [
          ...heads.map((h) => [h.code, h.name]),
          ["none", "No cost code"],
          ["held", "Held at project level"],
        ]
          .filter(([key]) => has(key))
          .map(([key, name]) => [
            name,
            ...sums.map((x) => x?.totals.get(key) ?? null),
          ]);
        return {
          extra: {
            available,
            byProject,
            checklist,
            canPropose: {
              account: can(actor, "fin.coa.edit"),
              costCode: can(actor, "fin.costcode.edit"),
              mapping: can(actor, "fin.coa.edit"),
              budget: projects.some((p) =>
                can(actor, "bud.budget.amend", { projectId: p.code }),
              ),
            },
          },
          tiles: [
            {
              key: "accounts",
              value: accounts,
              note: chart.counts.waiting
                ? chart.counts.waiting + " waiting"
                : null,
              formula: "Accounts in the chart and new accounts that wait",
              link: "/finance/chart-of-accounts",
            },
            {
              key: "costCodes",
              value: codes.counts.codes,
              note: codes.counts.heads + " heads",
              formula: "Approved cost codes under the first level heads",
              link: "/finance/cost-codes",
            },
            {
              key: "waiting",
              value: waiting.length,
              note: null,
              formula:
                "Change requests of the company and cost code revisions of the chosen projects",
              link: setupPath + "?chip=Waiting",
            },
            {
              key: "openYear",
              value: year,
              note: null,
              formula: "Financial year open for the chosen projects",
              link: setupPath,
            },
          ],
          chips: ["All", "Waiting", "Sent back", "Withdrawn"].map((k) => ({
            key: k.toLowerCase(),
            count: work.filter((r) => k === "All" || r.status === k).length,
          })),
          work,
          chart: bars.length
            ? {
                titleKey: "Budget by cost head",
                unit: "paise",
                projects: shown.map((p) => p.code),
                notes: sums.flatMap((x, i) =>
                  x?.waiting
                    ? [
                        {
                          project: shown[i].code,
                          reference: x.reference,
                          text: "after the mapping that waits",
                        },
                      ]
                    : [],
                ),
                data: bars,
              }
            : null,
        };
      },
    },
  });
}
