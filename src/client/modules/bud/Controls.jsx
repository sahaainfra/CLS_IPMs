import { grouped } from "./budgetSplit";
import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { Table, Facts, pct } from "./Components";
import { currency as money } from "./home/homeConfig";
import { distribute } from "./saleByWbs";
import { Chain } from "./common";
export function Controls({ page, rows, ctx }) {
  const [runs, tab] = useState(false);
  const history = useServerData(page === "alloc", "bud/alloc/runs", ctx.scope);
  if (page === "ledger") {
    const keys = ["budget", "committed", "actual", "balance", "variance"];
    const sums = keys.map((k) => rows.reduce((a, r) => a + r[k], 0));
    return (
      <>
        <section className="panel padBox">
          <h2>Cost control</h2>
          <Facts
            values={{ Budget: sums[0], Committed: sums[1], Actual: sums[2] }}
          />
        </section>
        <section className="panel padBox">
          <h2>Availability</h2>
          <Facts values={{ Balance: sums[3], Variance: sums[4] }} />
        </section>
        <Table
          heads={["WBS", ...keys]}
          rows={[
            ...rows.map((r) => [r.code, ...keys.map((k) => money(r[k]))]),
            ["Total", ...sums.map(money)],
          ]}
        />
      </>
    );
  }
  if (page === "check-settings")
    return Object.entries(grouped(rows, (r) => r.projectId)).map(
      ([project, docs]) => {
        const current = docs.filter((r) => r.state === "APPROVED").at(-1),
          pending = docs.find((r) => r.state === "SUBMITTED");
        return (
          current && (
            <form
              key={project}
              className="panel padBox stack"
              onSubmit={(e) => {
                e.preventDefault();
                ctx.write(
                  "check-config",
                  {
                    ...current.details,
                    ...Object.fromEntries(new FormData(e.currentTarget)),
                    projectId: project,
                  },
                  ctx.submit,
                );
              }}
            >
              <h2>{project}</h2>
              {Object.entries({
                pr: "Purchase request",
                po: "Purchase order",
                wo: "Work order",
                other: "Other commitment",
              }).map(([k, label]) => (
                <fieldset key={k}>
                  <legend>{label}</legend>Current ·{" "}
                  <strong>{current.details[k]}</strong>
                  {pending && (
                    <p>Waiting for approval · {pending.details[k]}</p>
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
                    Reason
                    <input name="reason" required />
                  </label>
                  <button>Propose for approval</button>
                </>
              )}
            </form>
          )
        );
      },
    );
  if (page === "alloc")
    return (
      <>
        <div className="chips">
          <button aria-pressed={!runs} onClick={() => tab(false)}>
            Rules
          </button>
          <button aria-pressed={runs} onClick={() => tab(true)}>
            Runs
          </button>
        </div>
        {runs && !history.data?.rows.length && <p>No runs yet</p>}
        {(runs ? history.data?.rows || [] : rows).map((d) => (
          <article className="panel padBox" key={d.id}>
            <h2>{d.reason}</h2>
            {d.label} ·{" "}
            {
              {
                REVENUE: "By revenue (contract value)",
                DIRECT: "By direct cost",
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
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  ctx.write(
                    "alloc/runs",
                    {
                      projectId: d.projectId,
                      ruleId: d.id,
                      amountPaise: Math.round(Number(f.get("amount")) * 100),
                      reason: f.get("reason"),
                    },
                    ctx.submit,
                  );
                }}
              >
                <label>
                  Amount (₹)
                  <input
                    type="number"
                    name="amount"
                    step=".01"
                    min=".01"
                    required
                  />
                </label>
                <label>
                  Reason
                  <input name="reason" required />
                </label>
                <button>Run for approval</button>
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
              <h2>
                {d.reason} · FY {d.details.year}
              </h2>
              <strong>
                {d.label} · {money(d.amountPaise)}
              </strong>
              {departments.map((r) => (
                <div key={r.name}>
                  <b>{r.name}</b>
                  <p>
                    Budget {money(r.amountPaise)} · Actual — from Finance (Step
                    23)
                  </p>
                  <progress value={r.amountPaise} max={d.amountPaise} />
                </div>
              ))}
              {page === "dept-budgets" ? (
                <button
                  onClick={() =>
                    ctx.go("/bud/dept-budget", "All", d.id, d.projectId)
                  }
                >
                  Open
                </button>
              ) : page === "dept-budget" ? (
                <>
                  <p>Even monthly distribution</p>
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
