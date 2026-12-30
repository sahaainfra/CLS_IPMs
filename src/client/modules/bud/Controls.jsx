import { DeskSection } from "../../platform/workdesk/DeskParts";
import { History as SectionHistory } from "lucide-react";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import {useWords} from "../../platform/LanguagePicker.jsx";
import { Protocol } from "./Approval";
import { Ledger } from "./Ledger";
import { TryCheck } from "./gate/BudgetGate";
import { grouped } from "./budgetSplit";
import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { Table, pct } from "./Components";
import { currency as money } from "./home/homeConfig";
import { distribute } from "./saleByWbs";
import { Chain } from "./common";
import { todayIST } from "../../../shared/today.js";
// A run shares the cost of a month that has ended.
const lastMonth = () => {
  const [y, m] = todayIST().split("-").map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
};
export function Controls({ page, rows, ctx }) {
  const word = useWords();
  const [runs, tab] = useState(false);
  const history = useServerData(page === "alloc", "bud/alloc/runs", ctx.scope);
  if (page === "ledger") return <Ledger ctx={ctx} checks={ctx.checks || []} />;
  if (page === "check-settings")
    return Object.entries(grouped(rows, (r) => r.projectId)).map(
      ([project, docs]) => {
        const current = docs
            .filter((r) => r.state === "APPROVED" && !r.details.head)
            .sort((a, b) => b.updated.localeCompare(a.updated))[0],
          pending = docs.find((r) => r.state === "SUBMITTED");
        return (
          current && (
            <section key={project} className="stack">
              <h2>{project}</h2>
              <Table
                heads={[
                  "Cost head",
                  "Start",
                  "PR",
                  "PO",
                  "WO",
                  "Other",
                  "Tolerance",
                ]}
                rows={docs
                  .filter((r) => r.state === "APPROVED")
                  .map((r) => [
                    r.details.head || "All heads",
                    r.details.start || todayIST(r.updated),
                    r.details.pr,
                    r.details.po,
                    r.details.wo,
                    r.details.other,
                    pct(r.details.tolerance || 0),
                  ])}
              />
              <p>
                {word("Gate · PR, PO and WO are blocked above the approved budget when set to Block.")}
              </p>
              {current.rights["check.use"] && (
                <TryCheck ctx={ctx} project={project} />
              )}
              {pending && <Protocol d={pending} ctx={ctx} />}
              <DeskSection title={word("History")} icon={SectionHistory} initial={false}>
                {docs.map((x) => (
                  <p key={x.id}>
                    {todayIST(x.updated)} · {x.reason} · {x.label} ·{" "}
                    {x.details.head || "All heads"} {word("· PR")} {x.details.pr} {word("· PO")}{" "}
                    {x.details.po} {word("· WO")} {x.details.wo}
                  </p>
                ))}
              </DeskSection>
              <form
                className="panel padBox fields"
                onSubmit={(e) => {
                  e.preventDefault();
                  ctx.write(
                    "check-config",
                    {
                      ...current.details,
                      ...Object.fromEntries(new FormData(e.currentTarget)),
                      tolerance: Number(
                        new FormData(e.currentTarget).get("tolerance"),
                      ),
                      projectId: project,
                    },
                    ctx.submit,
                  );
                }}
              >
                {current.rights["check.configure"] && !pending && (
                  <>
                    <label>
                      {word("Cost head")}
                      <select name="head">
                        <option value="">{word("All heads")}</option>
                        {[
                          "MATERIAL",
                          "PLANT_CONCRETE",
                          "LABOUR",
                          "EQUIPMENT",
                          "SUBCONTRACT",
                          "OTHER",
                          "OVERHEAD",
                          "TRANSPORT",
                        ].map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {word("Start date")}
                      <input type="date" required name="start" />
                    </label>
                    <label>
                      {word("Tolerance %")}
                      <input
                        type="number"
                        name="tolerance"
                        min="0"
                        max="100"
                        step=".01"
                        defaultValue={current.details.tolerance}
                      />
                    </label>
                  </>
                )}
                {Object.entries({
                  plan: "Planning",
                  alloc: "Material allocation",
                  issue: "Material issue",
                  pr: "Purchase request",
                  po: "Purchase order",
                  wo: "Work order",
                  other: "Other commitment",
                }).map(([k, label]) => (
                  <fieldset key={k}>
                    <legend>{label}</legend>{word("Current ·")}{" "}
                    <strong>{current.details[k]}</strong>
                    {pending && (
                      <p>{word("Waiting for approval ·")} {pending.details[k]}</p>
                    )}
                    {current.rights["check.configure"] && !pending && (
                      <div className="chips">
                        {["Off", "Warn", "Block"].map((v) => (
                          <label key={v} className="mode">
                            <input
                              type="radio"
                              name={k}
                              value={v}
                              defaultChecked={current.details[k] === v}
                            />
                            {v}
                          </label>
                        ))}
                      </div>
                    )}
                  </fieldset>
                ))}
                {current.rights["check.configure"] && !pending && (
                  <>
                    <label>
                      {word("Reason")}
                      <input name="reason" required />
                    </label>
                    <button>{word("Propose for approval")}</button>
                  </>
                )}
              </form>
            </section>
          )
        );
      },
    );
  if (page === "alloc")
    return (
      <>
        <DeskTabs>
          <button aria-pressed={!runs} onClick={() => tab(false)}>
            {word("Rules")}
          </button>
          <button aria-pressed={runs} onClick={() => tab(true)}>
            {word("Runs")}
          </button>
        </DeskTabs>
        {runs && !history.data?.rows.length && <p>{word("No runs yet")}</p>}
        {(runs ? history.data?.rows || [] : rows).map((d) => (
          <article className="panel padBox" key={d.id}>
            <div className="budHead">
              <h2>{d.reason}</h2>
              <span className="status">{d.label}</span>
            </div>
            {
              {
                REVENUE: "By revenue (contract value)",
                DIRECT: "By direct cost",
                TURNOVER: "By turnover in the books",
                MONTHS: "By months of work",
                FIXED: "Fixed percentages",
              }[d.details.method]
            }
            {d.details.shares.map((s) => (
              <p key={s.projectId}>
                {s.projectId} · {pct(s.pct)} {runs && money(s.amount)}
              </p>
            ))}
            <Chain protocol={d.protocol} t={ctx.t} />
            {!runs && d.rights["alloc.run"] && d.state === "APPROVED" && (
              <form
                className="fields"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  ctx.write(
                    "alloc/runs",
                    {
                      projectId: d.projectId,
                      ruleId: d.id,
                      amountPaise: Math.round(Number(f.get("amount")) * 100),
                      month: f.get("month"),
                      reason: f.get("reason"),
                    },
                    ctx.submit,
                  );
                }}
              >
                <label>
                  {word("Month")}
                  <input
                    type="month"
                    name="month"
                    max={lastMonth()}
                    defaultValue={lastMonth()}
                    required
                  />
                </label>
                <label>
                  {word("Amount (₹)")}
                  <input
                    type="number"
                    name="amount"
                    step=".01"
                    min=".01"
                    required
                  />
                </label>
                <label>
                  {word("Reason")}
                  <input name="reason" required />
                </label>
                <button>{word("Run for approval")}</button>
              </form>
            )}
          </article>
        ))}
      </>
    );
  return (
    <>
      {!rows.length && "No matching records"}
      {rows
        .filter((d) => !ctx.route.id || ctx.route.id === d.id)
        .map((d) => {
          const departments = d.details.departments;
          const monthly = departments.map((r) =>
            distribute(r.amountPaise, Array(12).fill(1)),
          );
          return (
            <section key={d.id} className="panel padBox stack">
              <div className="budHead">
                <h2>
                  {d.reason} {word("· FY")} {d.details.year}
                </h2>
                <span className="status">{d.label}</span>
                <strong>{money(d.amountPaise)}</strong>
              </div>
              <div className="budSplit">
                {departments.map((r) => (
                  <div key={r.name} className="budPair">
                    <span>{r.name}</span>
                    <b>{money(r.amountPaise)}</b>
                    <progress value={r.amountPaise} max={d.amountPaise} />
                  </div>
                ))}
              </div>
              <p>{word("Actual — from Finance (Step 23)")}</p>
              {page === "dept-budgets" ? (
                <button
                  onClick={() =>
                    ctx.go("/bud/dept-budget", "All", d.id, d.projectId)
                  }
                >
                  {word("Open|button")}
                </button>
              ) : page === "dept-budget" ? (
                <>
                  <p>{word("Even monthly distribution")}</p>
                  <Table
                    heads={[
                      "Department",
                      ..."Apr May Jun Jul Aug Sep Oct Nov Dec Jan Feb Mar".split(
                        " ",
                      ),
                    ]}
                    rows={departments.map((r, i) => [
                      r.name,
                      ...monthly[i].map(money),
                    ])}
                  />
                  <Chain protocol={d.protocol} t={ctx.t} />
                </>
              ) : (
                <Table
                  heads={["Department", "Budget", "Actual"]}
                  rows={[
                    ...departments.map((r) => [
                      r.name,
                      money(r.amountPaise),
                      "—",
                    ]),
                    ["Total", money(d.amountPaise), "—"],
                  ]}
                />
              )}
            </section>
          );
        })}
    </>
  );
}
