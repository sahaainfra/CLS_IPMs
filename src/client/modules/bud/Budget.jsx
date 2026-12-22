import { Comparison, Approval, Effect, Reasons } from "./Approval";
import { useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { WorkList } from "../../platform/workdesk/WorkList";
import { StepBar } from "../../platform/workdesk/StepBar";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { reportDocument } from "../../platform/print/reportDocument";
import { currency as money } from "./home/homeConfig";
import { Pending, translate, Chain, Switch } from "./common";
import { Facts, pct } from "./Components";
import Workbench from "./Workbench";
import Generate from "./Generate";
import { Controls } from "./Controls";
import { budPages } from "./index";
const types = {
  TRANSFER: "Transfer between lines",
  DRAWDOWN: "Contingency drawdown",
  REVISION: "Budget revision",
  VARIATION: "Revision from a variation",
};
function Print({ d, ctx }) {
  const report = async (format) => {
    const data = await api(
      "bud/budgets/" + (format === "print" ? d.id + "/print" : format),
      { project: d.projectId, query: { id: d.id } },
    );
    return reportDocument({
      key: "bud-dashboard",
      chain: "projects",
      company: { name: ctx.actor.companyName },
      title: "Budget · " + d.reference,
      period: d.details.start + " – " + d.details.end,
      project: d.projectId,
      filters: d.reference,
      user: ctx.actor,
      approved: d.state === "APPROVED",
      docType: d.protocol ? "BUD_BUDGET" : undefined,
      docId: d.protocol ? d.id : undefined,
      columns: [
        { key: "name", label: "Version", width: 30 },
        { key: "sale", label: "Contract", type: "money", width: 25 },
        { key: "cost", label: "Cost", type: "money", width: 25 },
        { key: "margin", label: "Margin", type: "money", width: 20 },
      ],
      rows: [
        {
          name: data.reference,
          sale: data.margin.salePaise / 100,
          cost: data.amountPaise / 100,
          margin: data.margin.marginPaise / 100,
        },
      ],
      notes: d.reason,
    });
  };
  return (
    <>
      {d.rights["budget.print"] && (
        <DownloadButtons report={() => report("print")} formats={["pdf"]} />
      )}
      {d.rights["budget.export"] && (
        <DownloadButtons report={() => report("export")} formats={["xlsx"]} />
      )}
    </>
  );
}
function Register({ rows, ctx }) {
  const [id, select] = useState(""),
    [chip, filter] = useState("All");
  const [type, setType] = useState(""),
    [state, setState] = useState("");
  const items = rows
    .filter((x) => (!type || x.kind === type) && (!state || x.label === state))
    .map((d) => ({
      ...d,
      project: d.projectId,
      status:
        d.state === "APPROVED"
          ? "Done"
          : d.state === "SUBMITTED"
            ? "Waiting"
            : "Progress",
      title:
        d.reference +
        " · " +
        (d.margin
          ? "Rev " + d.revision + (d.revision ? " Revised" : " Original")
          : types[d.kind]),
      date: d.projectId,
      meta: (
        <>
          {money(d.amountPaise)} ·{" "}
          {d.margin ? (
            <>
              Contract {money(d.margin.salePaise)} · {pct(d.margin.marginPct)}{" "}
              {d.margin.warning && <b className="below">Above margin limit</b>}
            </>
          ) : (
            <>
              {d.reason} · {pct(d.details.percent)} ·{" "}
              {d.protocol?.waitingWith?.role || d.label}
            </>
          )}
        </>
      ),
    }));
  const d = items.find((x) => x.id === id) || items[0];
  const detail = d && (
    <aside className="panel padBox detail">
      <h2>{d.reference}</h2>
      <p>{d.reason}</p>
      {d.margin && (
        <Facts
          values={{
            Direct: d.margin.direct,
            Overheads: d.margin.overheads,
            Contingency: d.margin.contingency,
            Reserve: d.margin.reserve,
          }}
        />
      )}
      <Chain protocol={d.protocol} t={ctx.t} />
      <div className="chips">
        <button className="primary" onClick={() => ctx.open(d)}>
          Open
        </button>
        {d.margin && (
          <>
            {ctx.hasPath("/bud/compare") && (
              <button onClick={() => ctx.compare(d)}>
                Compare with previous version
              </button>
            )}
            <Print d={d} ctx={ctx} />
          </>
        )}
      </div>
    </aside>
  );
  return (
    <>
      {ctx.route.path === "/bud/changes" && (
        <div className="budCards">
          <label>
            Type
            <select onChange={(e) => setType(e.target.value)}>
              <option value="">All</option>
              {Object.entries(types).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select onChange={(e) => setState(e.target.value)}>
              <option value="">All</option>
              {[...new Set(rows.map((r) => r.label))].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      <div className="budRegister">
        <WorkList
          rows={items}
          {...{ select, chip, filter, detail }}
          selected={id}
          t={ctx.t}
          chipOptions={["All", "Waiting", "Done"]}
        />
        <div className="budSide">{detail}</div>
      </div>
    </>
  );
}
function Change({ d, ctx }) {
  const [kind, set] = useState(
      ctx.route.q?.includes("~") && Number(ctx.route.q.split("~")[1])
        ? "REVISION"
        : "TRANSFER",
    ),
    [preview, save] = useState(null);
  if (!d) return <p>Approved budget required</p>;
  const [node, delta] = ctx.route.q?.split("~") || [];
  return (
    <form
      className="panel padBox stack"
      onChange={() => save(null)}
      onSubmit={(e) => {
        e.preventDefault();
        const b = Object.fromEntries(new FormData(e.currentTarget));
        ctx.write(
          preview ? "changes" : "changes/preview",
          {
            ...b,
            decrease: b.decrease === "yes",
            amountPaise: Math.round(+b.amount * 100),
          },
          preview ? ctx.open : save,
        );
      }}
    >
      <h2>{d.reference}</h2>
      <label>
        Type
        <select name="kind" value={kind} onChange={(e) => set(e.target.value)}>
          {Object.entries(types)
            .filter(
              ([k]) =>
                !["REVISION", "VARIATION"].includes(k) ||
                d.rights["budget.amend"],
            )
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
        </select>
      </label>
      {(["TRANSFER", "DRAWDOWN"].includes(kind) ? ["from", "to"] : ["to"]).map(
        (k) => (
          <label key={k}>
            {k === "from" ? "From" : "To"}
            <select
              name={k}
              key={kind}
              defaultValue={
                k === "to"
                  ? d.margin.lines.find((l) => l.wbs_code === node)?.id
                  : ""
              }
              required
            >
              {d.margin.lines
                .filter((l) =>
                  k === "from" && kind === "DRAWDOWN"
                    ? l.category === "CONTINGENCY"
                    : l.wbs_code,
                )
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.wbs_code} · {l.resource} · {money(l.amount_paise)}
                  </option>
                ))}
            </select>
          </label>
        ),
      )}
      <label>
        Amount (₹)
        <input
          name="amount"
          required
          type="number"
          min=".01"
          step=".01"
          defaultValue={Math.abs(+delta) / 100 || ""}
        />
      </label>
      {["REVISION", "VARIATION"].includes(kind) && (
        <label>
          Cost direction
          <select name="decrease" defaultValue={+delta < 0 ? "yes" : "no"}>
            <option value="no">Increase</option>
            <option value="yes">Decrease</option>
          </select>
        </label>
      )}
      <Reasons project={d.projectId} value={+delta ? "RATE_ESCALATION" : ""} />
      <label>
        Reason
        <input
          name="reason"
          required
          defaultValue={+delta ? "Rate escalation" : ""}
        />
      </label>
      <label>
        Due
        <input type="date" name="due" required />
      </label>
      {preview && <Effect data={preview} />}
      <button>{preview ? "Save draft" : "Preview effect"}</button>
    </form>
  );
}
export default function Budget({ scope, route, actor, go, choose, hasPath }) {
  const page = route.path.slice(5),
    t = translate(actor.language);
  const [rev, set] = useState(0),
    [err, fail] = useState(""),
    [busy, lock] = useState(false);
  const retry = () => set((n) => n + 1);
  const source =
    {
      changes: "changes",
      ledger: "ledger",
      "check-settings": "check-config",
      "dept-budgets": "departments",
      "dept-budget": "departments",
      "dept-report": "dept-report",
      alloc: "allocations",
    }[page] || "budgets";
  const list = useServerData(
    true,
    "bud/" + (page === "generate" ? "project-options" : source),
    scope,
    undefined,
    String(rev),
  );
  const rows = list.data?.rows || [];
  const project = scope === "all" ? list.data?.projects[0]?.code : scope;
  const single = rows.filter((x) => x.projectId === project);
  const active = single.find((x) => x.state === "APPROVED");
  const compareMode = page === "compare" || route.q === "compare";
  const recordPage =
    ["budget", "change", "budgets"].includes(page) || compareMode;
  const id =
    recordPage && !compareMode
      ? route.id || (page === "budgets" ? "" : active?.id)
      : "";
  const record = useServerData(
      !!id,
      "bud/budgets/" + id,
      scope,
      undefined,
      String(rev),
    ),
    d = record.data;
  const error = list.error || record.error;
  if (error || !list.data || (id && !d))
    return <Pending error={error} t={t} retry={retry} />;
  function open(row) {
    go(
      row.kind === "BUDGET" ? "/bud/budget" : "/bud/change",
      "All",
      row.id,
      row.projectId,
    );
  }
  /** @param {(data:any)=>any} [done] */
  async function write(path, b, done = retry, method = "POST") {
    lock(true);
    fail("");
    try {
      const result = await api("bud/" + path, {
        method,
        body: { projectId: d?.projectId || project, ...b },
      });
      await done(result);
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  async function submit(doc) {
    if (doc.margin && !doc.phases.length)
      await api("bud/budgets/" + doc.id + "/phasing/generate", {
        method: "POST",
        body: { projectId: doc.projectId, profile: "SCURVE" },
      });
    await write((doc.margin ? "budgets/" : "documents/") + doc.id + "/submit", {
      projectId: doc.projectId,
      version: doc.version,
    });
  }
  const ctx = {
    hasPath,
    print: (r) => <Print d={r} ctx={{ actor }} />,
    scope,
    route,
    go,
    actor,
    project,
    write,
    retry,
    open,
    submit,
    t,
    compare: (r) =>
      go("/bud/compare", "All", r.revision ? r.id : "", r.projectId),
    change: (node, delta) =>
      go("/bud/change", "All", "", d.projectId, { q: node + "~" + delta }),
  };
  return (
    <div className="budPage budDesk stack" aria-busy={busy}>
      <header className="heading">
        <h1>{t(budPages.find((r) => r.path === route.path)?.label)}</h1>
        <button onClick={() => go("/bud/home", "All", "", scope)}>
          {t("Budget")}
        </button>
      </header>
      {!route.id && (
        <Switch
          projects={list.data.projects}
          {...{ choose, t }}
          scope={
            (recordPage && page !== "budgets") || page === "generate"
              ? project
              : scope
          }
          all={!((recordPage && page !== "budgets") || page === "generate")}
        />
      )}
      {err && <p role="alert">{err}</p>}
      {page === "generate" ? (
        <Generate ctx={ctx} />
      ) : compareMode ? (
        <Comparison ctx={ctx} docs={single} />
      ) : page === "change" && !route.id ? (
        active?.rights["change.create"] ? (
          <Change d={d} ctx={ctx} />
        ) : (
          <p>No change access or approved budget</p>
        )
      ) : d ? (
        <>
          <h2>
            {d.reference} · {t(d.label)}
          </h2>
          <StepBar
            steps={["Prepare", "Check", "Approve", "Locked"]}
            current={
              d.state === "APPROVED" ? 3 : d.state === "SUBMITTED" ? 2 : 0
            }
          />
          {d.margin ? (
            <Workbench key={d.id} {...{ d, ctx }} />
          ) : (
            <>
              <p>
                {d.reason} · {money(d.amountPaise)}
              </p>
              <p>
                {d.details.source} → {d.details.target}
              </p>
            </>
          )}
          <Approval d={d} ctx={ctx} />
          <Chain protocol={d.protocol} t={t} />
          {d.canSubmit &&
            (d.state === "RETURNED" && d.margin ? (
              <button onClick={() => write("budgets/" + d.id + "/reopen", {})}>
                Reopen for correction
              </button>
            ) : (
              <button onClick={() => submit(d).catch((e) => fail(e.message))}>
                Send for approval
              </button>
            ))}
        </>
      ) : ["budgets", "changes"].includes(page) ? (
        <>
          <details>
            <summary>Budget pages</summary>
            <div className="chips">
              {[
                "generate",
                "changes",
                "change",
                "ledger",
                "check-settings",
                "dept-budgets",
                "dept-report",
                "alloc",
              ].map(
                (k) =>
                  hasPath("/bud/" + k) &&
                  page !== k && (
                    <button
                      key={k}
                      onClick={() => go("/bud/" + k, "All", "", scope)}
                    >
                      {t(budPages.find((x) => x.path === "/bud/" + k).label)}
                    </button>
                  ),
              )}
            </div>
          </details>
          <Register
            rows={
              route.q === "waiting"
                ? rows.filter((x) => x.state === "SUBMITTED")
                : rows
            }
            ctx={ctx}
          />
        </>
      ) : page === "budget" ? (
        <p>No budget yet</p>
      ) : (
        <Controls page={page} rows={rows} ctx={ctx} />
      )}
    </div>
  );
}
