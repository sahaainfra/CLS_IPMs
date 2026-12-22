import { useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { Facts, Table, pct } from "./Components";
import { currency as money } from "./home/homeConfig";
import { Pending } from "./common";
export function Reasons({ project, value = "" }) {
  const r = useServerData(true, "bud/reasons", project);
  return (
    <label>
      Reason code
      <select name="reasonType" defaultValue={value} required>
        <option value="">Choose reason</option>
        {r.data?.rows.map((x) => (
          <option key={x.code} value={x.code}>
            {x.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Revision({ d, ctx }) {
  return (
    d.state === "APPROVED" &&
    d.rights["budget.amend"] && (
      <details className="panel padBox">
        <summary>Revise</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ctx.write(
              "budgets/" + d.id + "/amend",
              Object.fromEntries(new FormData(e.currentTarget)),
              ctx.open,
            );
          }}
        >
          <Reasons project={d.projectId} />
          <label>
            Reason
            <input name="reason" required />
          </label>
          <button>Create revision</button>
        </form>
      </details>
    )
  );
}
export function Effect({ data }) {
  return (
    <section className="panel padBox">
      <h2>Effect preview</h2>
      {!data.delta && <p>Budget total unchanged · margin unchanged</p>}
      <Facts
        values={{
          "Budget before": data.before,
          "Budget after": data.after,
          Change: pct(data.percent),
          "Margin before":
            money(data.marginBefore) + " · " + pct(data.pctBefore),
          "Margin after":
            money(data.marginAfter) +
            " · " +
            pct(data.pctAfter) +
            " · " +
            (data.pctAfter < data.targetPct ? "Below target" : "Above target"),
          "Contingency left": data.contingency,
        }}
      />
      <p>
        {data.approvers
          ?.map((a) => [a.name, a.role].filter(Boolean).join(" · "))
          .join(" → ")}
      </p>
    </section>
  );
}
export function Comparison({ ctx, docs }) {
  const [a, setA] = useState(
      docs.find((v) => v.id === ctx.route.id)?.parentId ||
        docs.find((v) => v.state === "APPROVED")?.id ||
        "",
    ),
    [b, setB] = useState(
      ctx.route.id || docs.find((v) => v.parentId)?.id || "",
    ),
    [by, set] = useState("wbs"),
    [only, toggle] = useState(true);
  const query = { from: a, to: b, by };
  const result = useServerData(
    !!(a && b && a !== b),
    "bud/compare",
    ctx.project,
    query,
  );
  const data = result.data,
    rows = data?.rows.filter((r) => !only || r.difference) || [];
  function picker(label, value, change) {
    return (
      <label>
        {label}
        <select value={value} onChange={(e) => change(e.target.value)}>
          <option value="">Choose version</option>
          {docs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.reference} Rev {d.revision}
            </option>
          ))}
        </select>
      </label>
    );
  }
  async function download() {
    const csv = await api("bud/compare/export", {
      project: ctx.project,
      query,
    });
    const blob = new Blob(
      [
        "\uFEFFGroup,Before INR,After INR,Difference INR,Change %,Reason\r\n",
        csv.rows
          .filter((r) => !only || r.difference)
          .map((r) =>
            [
              r.key,
              r.before / 100,
              r.after / 100,
              r.difference / 100,
              r.pct,
              r.reason,
            ]
              .map(
                (v) =>
                  '"' +
                  String(v ?? "")
                    .replace(/^[=+@-]/, "'$&")
                    .replaceAll('"', '""') +
                  '"',
              )
              .join(","),
          )
          .join("\n"),
      ],
      { type: "text/csv" },
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "comparison.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  return (
    <>
      <div className="budCards">
        {picker("Before", a, setA)}
        {picker("After", b, setB)}
      </div>
      <div className="chips">
        {["wbs", "line", "resource"].map((k) => (
          <button key={k} aria-pressed={by === k} onClick={() => set(k)}>
            {k.toUpperCase()}
          </button>
        ))}
        <button aria-pressed={only} onClick={() => toggle(!only)}>
          Changed only
        </button>
      </div>
      {data ? (
        <>
          <h2>
            {data.from} → {data.to}
          </h2>
          <strong>Difference · {money(data.difference)}</strong>
          <Table
            heads={["Group", "Before", "After", "Difference", "%", "Reason"]}
            rows={rows.map((r) => [
              r.key,
              money(r.before),
              money(r.after),
              money(r.difference),
              pct(r.pct),
              r.reason,
            ])}
          />
          {docs[0]?.rights["budget.export"] && (
            <button onClick={download}>Download CSV</button>
          )}
        </>
      ) : !a || !b || a === b ? (
        <p>Choose two different versions</p>
      ) : (
        <Pending error={result.error} retry={ctx.retry} t={ctx.t} />
      )}
    </>
  );
}
export function Approval({ d, ctx }) {
  const p = d.protocol,
    [comment, set] = useState(""),
    [err, fail] = useState("");
  const before = d.versions?.find((x) => x.id === d.parentId);
  const compare = useServerData(
    !!before && ctx.hasPath("/bud/compare"),
    "bud/compare",
    d.projectId,
    { from: d.parentId, to: d.id, by: "line" },
  );
  async function act(action) {
    try {
      await api(
        "workflow/" +
          (action === "withdraw"
            ? "instances/" + p.instanceId + "/withdraw"
            : "tasks/" + p.taskId + "/act"),
        { method: "POST", body: { action, comment } },
      );
      ctx.retry();
    } catch (e) {
      fail(e.message);
    }
  }
  const waiting = p?.waitingWith;
  return (
    <section className="panel padBox stack">
      <h2>
        {d.projectId} · {d.reference}
      </h2>
      {waiting && (
        <p>
          Waiting for {waiting.names.join(", ")} ({waiting.step}) since{" "}
          {waiting.since.slice(0, 10)}.{" "}
          {before && before.reference + " remains in force."}
        </p>
      )}
      <p>{d.reason}</p>
      {before && (
        <>
          <p>
            {money(before.amountPaise)} → {money(d.amountPaise)} ·{" "}
            {pct(before.pct)} → {pct(d.margin.marginPct)} {d.margin.word}
          </p>
          {compare.data?.rows
            .filter((r) => r.difference)
            .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference))
            .slice(0, 3)
            .map((r) => (
              <p key={r.key}>
                {r.key} · {money(r.difference)}
              </p>
            ))}
        </>
      )}
      {d.details.before && <Effect data={d.details} />}
      {ctx.actor.permissions.includes("core.file.view") && (
        <RecordFiles
          actor={ctx.actor}
          entityType="bud_documents"
          entityId={d.id}
          projectId={d.projectId}
          language={ctx.actor.language}
          canAttach={d.rights[d.margin ? "budget.edit" : "change.create"]}
        />
      )}
      {err && <p role="alert">{err}</p>}
      {p?.canWithdraw && (
        <button onClick={() => act("withdraw")}>Withdraw</button>
      )}
      {p?.canAct?.length > 0 && (
        <>
          <label>
            Review reason
            <input value={comment} onChange={(e) => set(e.target.value)} />
          </label>
          <PhoneActionBar>
            <button className="primary" onClick={() => act("approve")}>
              Approve
            </button>
            <button disabled={!comment.trim()} onClick={() => act("return")}>
              Send back
            </button>
          </PhoneActionBar>
        </>
      )}
      {d.parentId && !d.margin && (
        <button
          onClick={() => ctx.go("/bud/budget", "All", d.parentId, d.projectId)}
        >
          View full budget
        </button>
      )}
    </section>
  );
}
