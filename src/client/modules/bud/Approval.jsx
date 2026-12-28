import { DeskTabs } from "../../platform/workdesk/DeskParts";
import {useWords} from "../../platform/LanguagePicker.jsx";
import { ApprovalProtocol } from "../../platform/workflow/ApprovalProtocol";
import { openRevision, revisionAction } from "./revisions";
import { useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";

import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { Facts, Table, pct } from "./Components";
import { currency as money } from "./home/homeConfig";
import { Pending } from "./common";
import { todayIST } from "../../../shared/today.js";
export function Reasons({ project, value = "" }) {
  const word = useWords();
  const r = useServerData(true, "bud/reasons", project);
  return (
    <label>
      {word("Reason code")}
      <select
        key={r.data ? value : "loading"}
        name="reasonType"
        defaultValue={value}
        required
      >
        <option value="">{word("Choose reason")}</option>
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
  const word = useWords();
  const open = openRevision(d.versions);
  if (d.state !== "APPROVED") return null;
  const [type, wbs, item] = (ctx.route.q || "").split("~");
  if (!d.rights["budget.amend"] || (open && wbs))
    return wbs ? (
      <section className="panel padBox stack">
        <h2>{word("Revise budget")}</h2>
        <Reasons project={d.projectId} value={type} />
        <p>
          {wbs} · {item}
        </p>
        <p>
          {open
            ? "Waiting for Rev " + open.revision + " to be decided"
            : "A budget maker must create this revision"}
        </p>
      </section>
    ) : null;
  if (open)
    return <button onClick={() => ctx.open(open)}>{revisionAction(d, word)}</button>;
  if (!d.actions?.amend) return <button disabled>{revisionAction(d, word)}</button>;

  return (
    d.state === "APPROVED" &&
    d.rights["budget.amend"] && (
      <details open={!!wbs} className="panel padBox">
        <summary>{word("Revise budget")}</summary>
        <form
          className="fields"
          onSubmit={(e) => {
            e.preventDefault();
            ctx.write(
              "budgets/" + d.id + "/amend",
              {
                ...Object.fromEntries(new FormData(e.currentTarget)),
                reason:
                  e.currentTarget.reasonType.selectedOptions[0].textContent +
                  ": " +
                  e.currentTarget.reason.value,
              },
              ctx.open,
            );
          }}
        >
          <Reasons project={d.projectId} value={type} />
          <label>
            {word("Reason")}
            <input
              name="reason"
              defaultValue={[item, wbs].filter(Boolean).join(" · ")}
              required
            />
          </label>
          <label>
            {word("Expected change (₹, optional)")}
            <input type="number" step=".01" name="expected" />
          </label>
          <p className="wide">
            {word("Attach supporting evidence to the new draft before submitting.")}
          </p>
          <button>{word("Create revision")}</button>
        </form>
      </details>
    )
  );
}
export function Effect({ data }) {
  const word = useWords();
  return (
    <section className="panel padBox">
      <h2>{word("Effect preview")}</h2>
      {!data.delta && <p>{word("Budget total unchanged · margin unchanged")}</p>}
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
  const word = useWords();
  const latest =
    docs.find((v) => v.id === ctx.route.id) || docs.find((v) => v.parentId);
  const [a, setA] = useState(
      latest?.parentId || docs.find((v) => v.state === "APPROVED")?.id || "",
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
          <option value="">{word("Choose version")}</option>
          {docs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.reference} {word("Rev")} {d.revision}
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
      <div className="budCompare">
        <div className="budSelects">
          {picker("Before", a, setA)}
          {picker("After", b, setB)}
        </div>
        <DeskTabs>
          {b && docs.some((v) => v.revision === 0 && v.id !== b) && (
            <button onClick={() => setA(docs.find((v) => v.revision === 0).id)}>
              {word("Against Rev 0")}
            </button>
          )}
          {["wbs", "line", "resource"].map((k) => (
            <button key={k} aria-pressed={by === k} onClick={() => set(k)}>
              {k.toUpperCase()}
            </button>
          ))}
          <button aria-pressed={only} onClick={() => toggle(!only)}>
            {word("Changed only")}
          </button>
        </DeskTabs>
      </div>
      {data ? (
        <>
          <div className="budHead">
            <h2>
              {data.from} → {data.to}
            </h2>
            <strong>{word("Difference ·")} {money(data.difference)}</strong>
          </div>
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
            <button onClick={download}>{word("Download CSV")}</button>
          )}
        </>
      ) : !a || !b || a === b ? (
        <p>{word("Choose two different versions")}</p>
      ) : (
        <Pending error={result.error} retry={ctx.retry} t={ctx.t} />
      )}
    </>
  );
}
export function Approval({ d, ctx }) {
  const word = useWords();
  const p = d.protocol;
  const before = d.versions?.find((x) => x.id === d.parentId);
  const compare = useServerData(
    !!before && ctx.hasPath("/bud/compare"),
    "bud/compare",
    d.projectId,
    { from: d.parentId, to: d.id, by: "line" },
  );
  const waiting = p?.waitingWith;
  return (
    <section className="panel padBox stack">
      <h2>
        {d.projectId} · {d.reference}
      </h2>
      {waiting && (
        <p>
          {word("Waiting for")} {waiting.names.join(", ")} ({waiting.step}{word(") since")}{" "}
          {todayIST(waiting.since)}.{" "}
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
      {p && !d.margin && <Protocol d={d} ctx={ctx} />}
      {d.parentId && !d.margin && (
        <button
          onClick={() => ctx.go("/bud/budget", "All", d.parentId, d.projectId)}
        >
          {word("View full budget")}
        </button>
      )}
    </section>
  );
}

export function Protocol({ d, ctx }) {
  const word = useWords();
  const docType = d.margin
    ? "BUD_BUDGET"
    : d.kind === "DRAWDOWN"
      ? "BUD_CONTINGENCY"
      : ["DEPARTMENT", "CONFIG", "ALLOCATION", "RUN"].includes(d.kind)
        ? "BUD_POLICY"
        : "BUD_CHANGE";
  return d.protocol ? (
    <ApprovalProtocol
      docType={docType}
      docId={d.id}
      language={ctx.actor.language}
      returnLabel="Send back"
      returnEvidence={pAttachment(d, ctx)}
      onChange={ctx.retry}
    />
  ) : (
    <p>{word("Approval begins after submission.")}</p>
  );
}

function pAttachment(d, ctx) {
  return d.protocol?.canAct?.length &&
    ctx.actor.permissions.includes("core.file.view") ? (
    <RecordFiles
      actor={ctx.actor}
      entityType="bud_documents"
      entityId={d.id}
      projectId={d.projectId}
      language={ctx.actor.language}
      canAttach={true}
    />
  ) : null;
}
