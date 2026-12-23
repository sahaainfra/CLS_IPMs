import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { currency as money } from "./home/homeConfig";
import { revLabel, openRevision } from "./revisions";
import { Table, pct } from "./Components";
import { Revision } from "./Approval";
export function RevisionTools({ d, ctx, canEdit }) {
  const [resource, pick] = useState(""),
    [rate, set] = useState(""),
    [only, toggle] = useState(true);
  const lines = d.margin.lines.filter((l) => l.resource === resource);
  const parent = d.versions.find((v) => v.id === d.parentId),
    live = d.versions.find((v) => v.state === "APPROVED"),
    open = openRevision(d.versions);
  const result = useServerData(
    !!parent && ctx.hasPath("/bud/compare"),
    "bud/compare",
    d.projectId,
    { from: d.parentId, to: d.id, by: "wbs" },
  );
  const rows = result.data?.rows || [],
    changed = rows
      .filter((r) => r.difference)
      .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));
  return (
    <>
      <section className="panel padBox stack">
        <strong>Revision mode · Rev 0 baseline</strong>
        {live && (
          <span>
            {live.reference} · {revLabel(live)} in force
          </span>
        )}
        {open && (
          <p>
            {revLabel(open)} · {open.label}{" "}
            {open.protocol?.waitingWith?.names.join(", ")}
          </p>
        )}
        <Revision {...{ d, ctx }} />
      </section>
      {parent && (
        <details open={canEdit} className="panel padBox">
          <summary>Revision summary · {changed.length} WBS changes</summary>
          <p>{d.reason}</p>
          <p>
            {money(parent.amountPaise)} → {money(d.amountPaise)} ·{" "}
            {money(d.amountPaise - parent.amountPaise)} (
            {pct(
              (100 * (d.amountPaise - parent.amountPaise)) / parent.amountPaise,
            )}
            )
          </p>
          <p>
            Margin {pct(parent.pct)} → {pct(d.margin.marginPct)} ·{" "}
            {d.margin.word} · Contingency {money(d.margin.contingency)}
          </p>
          <p>
            {d.readiness.length
              ? "Review outstanding checks"
              : "✓ Phasing adds up"}{" "}
            · {d.owner} → Project Control Manager → Project Manager → Finance →
            Project Director {d.amountPaise >= 50000000000 && "→ Director"}
          </p>
          <button aria-pressed={only} onClick={() => toggle(!only)}>
            Changed only
          </button>
          <Table
            heads={["WBS", revLabel(parent), revLabel(d), "Difference"]}
            rows={(only ? changed : rows).map((r) => [
              r.key,
              money(r.before),
              money(r.after),
              money(r.difference),
            ])}
          />
        </details>
      )}
      {canEdit && parent && (
        <details className="panel padBox">
          <summary>Change a rate</summary>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              ctx.write("revisions/" + d.id + "/rate-change", {
                ...Object.fromEntries(f),
                version: d.version,
                resource,
                ratePaise: Math.round(Number(rate) * 100),
              });
            }}
          >
            <label>
              Resource
              <select
                required
                value={resource}
                onChange={(e) => pick(e.target.value)}
              >
                <option value="">Choose resource</option>
                {[...new Set(d.margin.lines.map((l) => l.resource))].map(
                  (k) => (
                    <option key={String(k)}>{String(k)}</option>
                  ),
                )}
              </select>
            </label>
            <label>
              New rate (₹)
              <input
                type="number"
                min=".01"
                step=".01"
                required
                value={rate}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            <label>
              Applies from
              <input name="from" required type="date" />
            </label>
            <label>
              Reason
              <input name="reason" required defaultValue={d.reason} />
            </label>
            {lines.map((l) => (
              <p key={l.id}>
                {l.wbs_code} · {l.quantity_milli / 1000} {l.unit} ·{" "}
                {money(l.rate_paise)} → {money(Math.round(+rate * 100))} ·{" "}
                {money(Math.round((l.quantity_milli * +rate) / 10))}
              </p>
            ))}
            <button>Update {lines.length} lines</button>
          </form>
        </details>
      )}
    </>
  );
}
