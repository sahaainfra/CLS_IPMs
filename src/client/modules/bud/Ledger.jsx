import { DeskTabs } from "../../platform/workdesk/DeskParts";
import {useWords} from "../../platform/LanguagePicker.jsx";
import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { Facts, pct, Table } from "./Components";
import { currency as money } from "./home/homeConfig";
import { waitingLine } from "./ledgerValues";
import { Pending } from "./common";
import { todayIST } from "../../../shared/today.js";
function groupLabel({ code, projectId }) {
  return String(code).startsWith(projectId + ".")
    ? code
    : projectId + " · " + code;
}
function Amounts({ r }) {
  return (
    <>
      <Facts
        values={{
          Budget: r.budget,
          Committed: money(r.committed || null),
          Actual: money(r.actual || null),
          Available: r.balance,
        }}
      />
      <strong className={r.level === "Over" ? "missing" : ""}>
        {r.level} · {pct(r.usedPct)}
      </strong>
      <progress data-level={r.level} max="100" value={r.usedPct} />
    </>
  );
}
export function Ledger({ ctx, checks }) {
  const word = useWords();
  const [by, set] = useState("wbs");
  const { data, error } = useServerData(
    true,
    "bud/ledger/documents",
    ctx.scope,
    { by },
  );
  if (!data) return <Pending error={error} retry={ctx.retry} t={ctx.t} />;
  const rows = data.rows;
  return (
    <>
      <div className="budHead">
        <h2>{word("Availability")}</h2>
        <DeskTabs>
          {Object.entries({
            wbs: "By WBS",
            cost_code: "Cost code",
            cost_head: "Cost head",
            vendor: "Vendor",
          }).map(([k, label]) => (
            <button key={k} aria-pressed={k === by} onClick={() => set(k)}>
              {label}
            </button>
          ))}
        </DeskTabs>
      </div>
      <div className="budLedgerTable">
        <Table
          heads={[
            "Project and group",
            "Budget",
            "Committed",
            "Actual",
            "Available",
            "Used",
            "Level",
          ]}
          rows={rows.map((r) => [
            <details>
              <summary>
                {groupLabel(r)} · {r.reference}
              </summary>
              {r.documents.length ? (
                r.documents.map((x) => (
                  <p key={x.id}>
                    {x.doc_no} · {x.kind} · {money(x.amount_paise)} {word("· Consumed")}{" "}
                    {money(x.consumed)}
                  </p>
                ))
              ) : (
                <p>{word("No posted documents")}</p>
              )}
            </details>,
            money(r.budget),
            money(r.committed || null),
            money(r.actual || null),
            money(r.balance),
            <>
              {pct(r.usedPct)}
              <progress data-level={r.level} max="100" value={r.usedPct} />
            </>,
            r.level,
          ])}
        />
      </div>
      <div className="budLedgerCards panel">
        {rows.map((r) => (
          <details key={r.projectId + r.code}>
            <summary>
              <span>
                <b>{groupLabel(r)}</b>
                <small>
                  {r.reference} {word("· Left")} {money(r.balance)}
                </small>
              </span>
              <span className={"status " + r.level}>{r.level}</span>
            </summary>
            <Amounts r={r} />
            {r.documents.length ? (
              r.documents.map((x) => (
                <p key={x.id}>
                  {x.doc_no} · {x.kind} · {money(x.amount_paise)} {word("· Consumed")}{" "}
                  {money(x.consumed)}
                </p>
              ))
            ) : (
              <p>{word("No posted documents")}</p>
            )}
          </details>
        ))}
      </div>
      {!rows.some((r) => r.used) && <p>{waitingLine}</p>}
      <section className="panel padBox">
        <h2>{word("Gate · Last checks")}</h2>
        {!checks.length && "No checks yet"}
        {checks.map((c) => (
          <p key={c.id}>
            {c.stage} · {c.wbs_code} · {c.reference} · {money(c.amount_paise)} ·{" "}
            {c.result} · {todayIST(c.created_at)}
          </p>
        ))}
      </section>
    </>
  );
}
export function CostControl({ d, ctx }) {
  const word = useWords();
  const { data, error } = useServerData(true, "bud/cost-control", d.projectId);
  if (!data) return <Pending error={error} retry={ctx.retry} t={ctx.t} />;
  return (
    <section className="stack">
      <h2>{word("Cost control ·")} {d.inForce}</h2>
      {!data.enabled && <p>{word("Cost alerts are switched off for this company")}</p>}
      {data.alerts.map((a) => (
        <article className="panel padBox" key={a.id}>
          {a.cost_code} · {a.level} · {todayIST(a.created_at)} {word("· Told")}{" "}
          {a.told_to}
          {a.ack_at ? (
            <p>
              {word("Acknowledged by")} {a.ack_by} · {a.ack_at}
            </p>
          ) : (
            <button
              onClick={() =>
                ctx.write("cost-alerts/" + a.id + "/acknowledge", {})
              }
            >
              {word("Acknowledge")}
            </button>
          )}
        </article>
      ))}
      <Table
        heads={[
          "Cost code",
          "Budget",
          "Committed",
          "Actual",
          "Left",
          "Used",
          "Level",
        ]}
        rows={data.rows.map((r) => [
          r.code,
          money(r.budget),
          money(r.committed || null),
          money(r.actual || null),
          money(r.balance),
          pct(r.usedPct),
          r.level,
        ])}
      />
    </section>
  );
}
