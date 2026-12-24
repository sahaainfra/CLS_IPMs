import { useState } from "react";
import { api } from "../../../platform/api/client";
import { currency as money } from "../home/homeConfig";
import { BudgetLeft } from "../parts/BudgetLeft";
import { stages } from "./stages";
export function useBudgetGate(input) {
  const [answer, set] = useState(null),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const key = JSON.stringify(input);
  async function run() {
    lock(true);
    set(null);
    fail("");
    try {
      const result = await api("bud/check", {
        method: "POST",
        body: {
          ...input,
          amountPaise: Math.round(input.amount * 100),
          quantityMilli: Math.round((input.qty || 0) * 1000),
        },
      });
      set({ key, result });
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  const result = answer?.key === key ? answer.result : null;
  return {
    run,
    busy,
    error,
    result,
    disabled: busy || !result || result.blocked,
  };
}
export function BudgetGate({ input, ctx, children = undefined }) {
  const { run, busy, error, result: r, disabled } = useBudgetGate(input);
  return (
    <div className="stack">
      <button disabled={busy} onClick={run} type="button">
        Check budget
      </button>
      {error && <p role="alert">{error}</p>}
      {r && (
        <section className="panel padBox stack" aria-live="polite">
          <strong className={r.blocked ? "missing" : ""}>
            {r.decision} · {r.result}
          </strong>
          <BudgetLeft data={r} />
          <p>
            Asks {money(r.amountPaise)} · {money(r.leftAfter)} left after this
          </p>
          {r.waiting && (
            <p>
              Waiting for a revision · Allowed once {r.waiting.reference} is
              approved (waiting with {r.waiting.name})
            </p>
          )}
          {r.blocked && r.canAmend && r.budgetId && (
            <button
              onClick={() =>
                ctx.go(
                  "/bud/budget",
                  "All",
                  r.open?.id || r.budgetId,
                  input.projectId,
                  { q: [r.reasonType, r.wbsCode, r.item || ""].join("~") },
                )
              }
            >
              {r.open ? "Add to Rev " + r.open.revision : "Start a revision"}
            </button>
          )}
        </section>
      )}
      {children?.(disabled)}
    </div>
  );
}
export function TryCheck({ ctx, project, initial = undefined }) {
  const [fields, set] = useState({
    wbsId: initial?.wbs_code || "",
    costCodeId: initial?.cost_code || "",
    item: initial?.resource || "",
    stage: "PO",
    qty: "",
    amount: "",
  });
  const attr = (k) => ({
    value: fields[k],
    onChange: (e) => set({ ...fields, [k]: e.target.value }),
  });
  return (
    <section className="panel padBox fields">
      <h3 className="wide">Try a check</h3>
      <label>
        WBS node
        <input {...attr("wbsId")} />
      </label>
      <label>
        Cost code
        <input {...attr("costCodeId")} placeholder="All cost codes" />
      </label>
      <label>
        Item or resource
        <input {...attr("item")} />
      </label>
      <label>
        Stage
        <select {...attr("stage")}>
          {stages.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label>
        Quantity
        <input type="number" min="0" step=".001" {...attr("qty")} />
      </label>
      <label>
        Amount (₹)
        <input type="number" min="0" step=".01" {...attr("amount")} />
      </label>
      <div className="wide">
        <BudgetGate input={{ ...fields, projectId: project }} ctx={ctx} />
      </div>
      <small className="wide">
        Checks are logged. No order or commitment is posted.
      </small>
    </section>
  );
}
