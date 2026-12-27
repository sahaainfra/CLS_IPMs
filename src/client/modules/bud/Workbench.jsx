import { DeskTabs } from "../../platform/workdesk/DeskParts";
import {useWords} from "../../platform/LanguagePicker.jsx";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { BudgetLeft } from "./parts/BudgetLeft";
import { CostControl } from "./Ledger";
import { TryCheck } from "./gate/BudgetGate";
import { RevisionTools } from "./RevisionTools";
import { Cash } from "./Cash";
import { Protocol } from "./Approval";
import { grouped } from "./budgetSplit";
import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { Facts, Lines, Table, Tiles, pct } from "./Components";
import { currency as money } from "./home/homeConfig";
import { bySplit, resourceGroup, wbsRef, total } from "./budgetSplit";
import { percent } from "./saleByWbs";
import { whatIf } from "./saleGst";
import { Pending } from "./common";
import { todayIST } from "../../../shared/today.js";
function Strip({ m, part = undefined }) {
  const values = Object.entries({
    "Contract value": m.salePaise,
    "Cost budget": m.costPaise,
    ["Margin · " + pct(m.marginPct)]: m.marginPaise,
    ["After reserve · " + pct(m.afterReservePct)]: m.afterReservePaise,
    Target: pct(m.targetPct),
  });
  // On phone the WBS list keeps one row of figures above it; the rest follow.
  const shown =
    part === "first"
      ? values.slice(0, 3)
      : part === "rest"
        ? values.slice(3)
        : values;
  return (
    <>
      <Tiles values={Object.fromEntries(shown)} />
      {part !== "first" && m.warning && (
        <strong className="below">{m.message || "Above margin limit"}</strong>
      )}
    </>
  );
}
function Sale({ d, ctx }) {
  const word = useWords();
  const m = d.margin,
    [changes, set] = useState({});
  const delta = whatIf(m.lines, changes),
    amount = m.marginPaise - delta,
    ratio = percent(amount, m.salePaise);
  return (
    <>
      <section className="panel padBox">
        <h2>{word("Sale value and GST")}</h2>
        <Facts
          values={{
            "Sale without GST": m.salePaise,
            ["GST · " + pct(m.gstPct)]: m.gst,
            "Sale value with GST": m.withGst ?? m.hint,
            "Input credit": m.credit.total,
            "From Item Master": m.credit.master,
            "Default rates": m.credit.defaults,
            "Net GST": m.net ?? "—",
            ...(m.tds ? { "GST TDS": m.tds } : {}),
          }}
        />
        {m.tds > 0 && (
          <p>{word("GST TDS is credited in the cash ledger · Finance, Step 23")}</p>
        )}
        <p>
          {word("Budget and margin are without GST we get back. Confirm with tax adviser.")}
        </p>
      </section>
      <section className="panel padBox">
        <h2>{word("Margin waterfall")}</h2>
        {Object.entries({
          "Sale with GST": m.withGst,
          "Less GST": m.gst,
          "Sale value": m.salePaise,
          "Direct cost": m.direct,
          "Site overheads": m.overheads,
          Contingency: m.contingency,
          ["Margin · " + pct(m.marginPct)]: m.marginPaise,
          "Management reserve": m.reserve,
          ["After reserve · " + pct(m.afterReservePct)]: m.afterReservePaise,
          ["Head office " + (m.planned ? "(planned)" : "(allocated)")]: m.ho,
          ["Margin after head office · " + pct(m.afterOfficePct)]:
            m.afterOffice,
        }).map(([k, v]) => (
          <div key={k} className="budPair">
            <span>{k}</span>
            <b>{money(v)}</b>
            <progress
              max={m.withGst || m.salePaise}
              value={Math.max(0, v || 0)}
            />
          </div>
        ))}
        <strong>
          {m.word} · {pct(m.targetPct)}
        </strong>
      </section>
      <section>
        <h2>{word("Margin by billing part")}</h2>
        <div className="budCards">
          {m.parts.map((p) => (
            <article className="panel padBox" key={p.name}>
              <div className="budHead">
                <h3>{p.name}</h3>
                <span className="status">{p.basis}</span>
              </div>
              <Facts
                values={{
                  Sale: p.sale,
                  Cost: p.cost,
                  Margin: p.margin,
                  Rate: pct(p.pct),
                }}
              />
            </article>
          ))}
        </div>
        <p>{word("Site overheads and contingency are shared by direct cost.")}</p>
      </section>
      <section className="panel padBox">
        <h2>{word("What-if · unsaved")}</h2>
        <div className="fields">
          {["Steel", "Cement", "Concrete", "Diesel", "Labour"].map((k) => (
            <label key={k}>
              {k} %
              <input
                type="number"
                min="-10"
                max="10"
                step=".1"
                defaultValue="0"
                onChange={(e) => set({ ...changes, [k]: +e.target.value })}
              />
            </label>
          ))}
        </div>
        <Facts
          values={{
            "Cost change": delta,
            "New margin": amount,
            Rate: pct(ratio),
            Status: ratio < m.targetPct ? "Below target" : "Above target",
          }}
        />
        {ctx.hasPath("/bud/change") && d.rights["change.create"] && (
          <button onClick={() => ctx.change("", delta)}>
            {word("Raise a budget change")}
          </button>
        )}
      </section>
    </>
  );
}
function Bar({ lines }) {
  return (
    <div className="budBar">
      {Object.entries(bySplit(lines)).map(([k, v]) => (
        <span key={k} title={k + " · " + money(v)} style={{ flexGrow: v }} />
      ))}
    </div>
  );
}
function Resources({ m }) {
  const word = useWords();
  return (
    <section className="panel padBox">
      <h2>{word("Resource split")}</h2>
      <Bar lines={m.lines} />
      {Object.entries(bySplit(m.lines)).map(([k, v]) => (
        <details key={k}>
          <summary>
            {k} · {money(v)} · {pct(percent(v, m.costPaise))} {word("of budget ·")}{" "}
            {pct(percent(v, m.salePaise))} {word("of sale")}
          </summary>
          {m.lines
            .filter((l) => resourceGroup(l) === k)
            .sort((a, b) => b.amount_paise - a.amount_paise)
            .slice(0, 5)
            .map((l) => (
              <p key={l.id}>
                {l.resource} · {l.quantity_milli / 1000} {l.unit} ·{" "}
                {money(l.amount_paise)}
              </p>
            ))}
        </details>
      ))}
      {Object.entries(
        grouped(m.lines, (l) => wbsRef(l).split(".").slice(0, 2).join(".")),
      ).map(([k, ls]) => (
        <div key={k}>
          {k} · {money(total(ls))}
          <Bar lines={ls} />
        </div>
      ))}
    </section>
  );
}
function sheetRows(text) {
  if (text.trimStart().startsWith("[")) return JSON.parse(text);
  return text
    .trim()
    .split(/\r?\n/)
    .map((row) => {
      const cells = row.split("\t").map((cell) => cell.trim());
      const [resource, unit, qty, rate, category, wbsCode] = cells;
      if (cells.length < 5 || cells.length > 6 || !qty || !rate)
        throw new Error("Invalid sheet row");
      return {
        resource,
        unit,
        category: category.toUpperCase(),
        wbsCode,
        quantityMilli: Math.round(Number(qty.replaceAll(",", "")) * 1000),
        ratePaise: Math.round(Number(rate.replaceAll(",", "")) * 100),
      };
    });
}

function Editor({ line, d, ctx }) {
  const word = useWords();
  const [error, fail] = useState("");
  return (
    <form
      className="panel padBox fields"
      onSubmit={(e) => {
        e.preventDefault();
        const b = Object.fromEntries(new FormData(e.currentTarget));
        try {
          const path = "budgets/" + d.id + "/";
          const data = line.sheet
            ? { lines: sheetRows(String(b.lines)), reason: b.reason }
            : {
                ...b,
                ratePaise: Math.round(+b.rate * 100),
                quantityMilli: Math.round(+b.qty * 1000),
              };
          ctx.write(
            line.id
              ? "lines/" + line.id
              : path + (line.sheet ? "import" : "lines"),
            { ...data, version: d.version },
            ctx.retry,
            line.id ? "PATCH" : "POST",
          );
        } catch {
          fail("Check the import format");
        }
      }}
    >
      <h2 className="wide">
        {line.id ? "Edit line" : line.sheet ? "Import lines" : "Add line"}
      </h2>
      {line.sheet ? (
        <label>
          {word("Paste spreadsheet rows without headers · Resource, unit, quantity, rate (₹), type, WBS code")}
          <textarea required name="lines" />
        </label>
      ) : (
        <>
          <label>
            {word("Resource")}
            <input required name="resource" defaultValue={line.resource} />
          </label>
          <label>
            {word("Unit")}
            <input required name="unit" defaultValue={line.unit} />
          </label>
          <label>
            {word("WBS code")}
            <input name="wbsCode" defaultValue={line.wbs_code} />
          </label>
          <label>
            {word("Type")}
            <select name="category" defaultValue={line.category}>
              {[
                "MATERIAL",
                "PLANT_CONCRETE",
                "LABOUR",
                "EQUIPMENT",
                "TRANSPORT",
                "SUBCONTRACT",
                "OTHER",
                "OVERHEAD",
                "CONTINGENCY",
                "RESERVE",
              ].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            {word("Quantity")}
            <input
              required
              name="qty"
              type="number"
              step=".001"
              min=".001"
              defaultValue={line.quantity_milli / 1000 || 1}
            />
          </label>
          <label>
            {word("Rate (₹)")}
            <input
              required
              name="rate"
              type="number"
              min=".01"
              step=".01"
              defaultValue={line.rate_paise / 100 || ""}
            />
          </label>
        </>
      )}
      <label>
        {word("Reason")}
        <input required name="reason" />
      </label>
      <button>{word("Save line")}</button>
      {error}
    </form>
  );
}
function LineGate({ l, d, ctx }) {
  const word = useWords();
  const [expanded, setExpanded] = useState(false);
  const { data, error } = useServerData(
    expanded,
    "bud/availability",
    d.projectId,
    { wbsCode: l.wbs_code, costCode: l.cost_code || "", item: l.resource },
  );
  return (
    <details onToggle={(e) => setExpanded(e.currentTarget.open)}>
      <summary>{word("Budget left")}</summary>
      {data && <BudgetLeft data={data} />}
      {error && <p role="alert">{error}</p>}
      {expanded && <TryCheck project={d.projectId} ctx={ctx} initial={l} />}
    </details>
  );
}
export default function Workbench({ d, ctx }) {
  const word = useWords();
  const [reason, wbs, item] = (ctx.route.q || "").split("~");
  const request =
    wbs && ["NEW_ITEM", "QUANTITY_CHANGE", "RATE_CHANGE"].includes(reason);
  const canEdit = d.state === "DRAFT" && d.canSubmit && d.rights["budget.edit"];

  const [tab, show] = useState(
      ctx.route.q === "control"
        ? "Cost control"
        : ctx.route.q === "approvals"
          ? "Approvals"
          : "By WBS",
    ),
    [by, group] = useState("cost_code"),
    [filter, set] = useState("All"),
    [node, select] = useState(""),
    [line, edit] = useState(
      /** @returns {{id?:string,sheet?:boolean,resource?:string,wbs_code?:string} | null} */ () =>
        request && canEdit && reason === "NEW_ITEM"
          ? { resource: item, wbs_code: wbs }
          : null,
    );
  const m = d.margin,
    phone = usePhone(),
    split = phone && tab === "By WBS";
  const result = useServerData(
    true,
    "bud/budgets/" + d.id + "/views",
    d.projectId,
    { by: tab === "Views" ? by : "wbs" },
  );
  const rows = result.data?.rows || [],
    shown = rows.filter(
      (r) =>
        filter === "All" ||
        filter === r.word ||
        filter === r.code ||
        (filter === "Adjusted lines" && r.adjusted),
    );
  const chosen = m.lines.filter((l) => wbsRef(l) === node);
  return (
    <>
      {request && d.state !== "APPROVED" && (
        <section className="panel padBox">
          <strong>
            {
              {
                NEW_ITEM: "New item",
                QUANTITY_CHANGE: "Quantity change",
                RATE_CHANGE: "Rate change",
              }[reason]
            }{" "}
            · {wbs} · {item}
          </strong>
          {!canEdit && (
            <p>
              {word("This revision is")} {d.label}{word(". Only the maker can edit a draft. No line has been added.")}
            </p>
          )}
        </section>
      )}
      <Strip m={m} part={split ? "first" : undefined} />
      {d.state === "DRAFT" &&
        d.readiness.map((message, i) => (
          <p key={i} className="missing">
            {message}
          </p>
        ))}
      <DeskTabs className="budgetTabs">
        <DeskTabs>
          {[
            "By WBS",
            "Resources",
            "Lines",
            "Views",
            "Margin",
            "Versions",
            "Phasing",
            "Cash flow",
            "Approvals",
            ...(d.rights["check.view"] ? ["Cost control"] : []),
          ].map((k) => (
            <button
              key={k}
              aria-pressed={tab === k}
              onClick={() => {
                show(k);
                edit(null);
                select("");
              }}
            >
              {ctx.t(k)}
            </button>
          ))}
        </DeskTabs>
        {tab === "By WBS" && (
          <select
            aria-label={ctx.t("Filter WBS")}
            value={filter}
            onChange={(e) => {
              set(e.target.value);
              select("");
            }}
          >
            {[
              "All",
              "Below target",
              "Loss",
              "Adjusted lines",
              "Not on a WBS node",
            ].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        )}
      </DeskTabs>
      {["Phasing", "Cash flow"].includes(tab) ? (
        <Cash key={tab} {...{ d, ctx, tab }} />
      ) : tab === "Approvals" ? (
        <Protocol d={d} ctx={ctx} />
      ) : tab === "Cost control" && d.rights["check.view"] ? (
        <CostControl {...{ d, ctx }} />
      ) : tab === "Resources" ? (
        <Resources m={m} />
      ) : tab === "Margin" ? (
        <Sale d={d} ctx={ctx} />
      ) : tab === "Lines" ? (
        <>
          {canEdit && (
            <div className="chips">
              <button onClick={() => edit({})}>{word("Add line")}</button>
              <button onClick={() => edit({ sheet: true })}>{word("Import")}</button>
            </div>
          )}
          <Lines
            lines={m.lines}
            revision={d.revision}
            edit={canEdit ? edit : undefined}
          />
        </>
      ) : tab === "Versions" ? (
        <>
          <div className="chips">{ctx.print(d)}</div>
          <div className="panel budRows">
            {[...d.versions, ...d.changes]
              .sort((a, b) => b.updated.localeCompare(a.updated))
              .map((v) => (
                <article key={v.id}>
                  <div className="budHead">
                    <button onClick={() => ctx.open(v)}>
                      {v.reference}
                      {v.kind === "BUDGET" && " · Rev " + v.revision}
                    </button>
                    <span className="status">{v.label}</span>
                  </div>
                  <p>
                    {todayIST(v.updated)} · {v.reason} · {money(v.amountPaise)}{" "}
                    · {pct(v.pct)}
                  </p>
                  <p>
                    {word("Generated by")} {v.owner} {word("· Approved by")}{" "}
                    {v.protocol?.steps
                      .filter((s) => s.state === "APPROVED")
                      .map((s) => s.by)
                      .join(" → ")}{" "}
                    · {v.protocol?.waitingWith?.names.join(", ")}
                  </p>
                  {v.kind === "BUDGET" && (
                    <progress
                      value={v.amountPaise}
                      max={Math.max(...d.versions.map((x) => x.amountPaise))}
                    />
                  )}
                </article>
              ))}
          </div>
        </>
      ) : !result.data ? (
        <Pending error={result.error} retry={ctx.retry} t={ctx.t} />
      ) : tab === "Views" ? (
        <>
          <label>
            {word("Group by")}
            <select value={by} onChange={(e) => group(e.target.value)}>
              {[
                "cost_code",
                "cost_head",
                "resource",
                "work_package",
                "control_account",
              ].map((v) => (
                <option key={v} value={v}>
                  {v.replace("_", " ")}
                </option>
              ))}
            </select>
          </label>
          {by === "cost_code" && (
            <span>{word("Default code, full chart in Step 14")}</span>
          )}
          <Table
            heads={["Group", "Cost"]}
            rows={rows.map((r) => [r.code, money(r.cost)])}
          />
        </>
      ) : (
        <>
          <TreeTable
            selected={node}
            select={select}
            columns={[
              "WBS",
              "Sale",
              "With GST",
              "Cost",
              "% of budget",
              "Margin",
              "Margin %",
              "Status",
            ].map(ctx.t)}
            groups={Object.entries(
              grouped(shown, (r) => r.code.split(".").slice(0, 2).join(".")),
            ).map(([id, lines]) => {
              const section = result.data.tree[id];
              return {
                id,
                flat: lines.length === 1 && lines[0].code === id,
                label: (
                  <span>
                    {id} · {money(section.cost)} / {money(section.sale)} ·{" "}
                    {pct(section.pct)} {ctx.t(section.word)}
                  </span>
                ),
                items: lines.map((r) => ({
                  id: r.code,
                  title: r.code === r.name ? r.name : r.code + " · " + r.name,
                  detail:
                    ctx.t("Cost") + " " + money(r.cost) + " · " + pct(r.share),
                  status: ctx.t(r.word),
                  cells: [
                    money(r.sale),
                    money(r.gross),
                    money(r.cost),
                    pct(r.share),
                    money(r.margin),
                    pct(r.pct),
                    <span
                      className={r.word === "Above target" ? "above" : "below"}
                    >
                      {ctx.t(r.word)}
                      <progress max={r.sale || r.cost || 1} value={r.cost} />
                    </span>,
                  ],
                })),
              };
            })}
          />
          {node && (
            <aside className="panel padBox">
              <h2>{node}</h2>
              {d.details.boqItems
                ?.filter((x) => x.code === node)
                .map((x, i) => (
                  <p key={i}>
                    {word("BOQ ·")} {x.title} · {x.quantity / 1000} {x.unit} ×{" "}
                    {money(x.rate)}
                  </p>
                ))}
              {chosen.map((l) => (
                <article key={l.id}>
                  <h3>
                    {resourceGroup(l)} · {l.resource}
                  </h3>
                  <p>
                    {l.quantity_milli / 1000} {l.unit} × {money(l.rate_paise)} ·{" "}
                    {money(l.amount_paise)}
                  </p>
                  {d.revision > 0 && !l.generated_paise && (
                    <b>{word("New in Rev")} {d.revision}</b>
                  )}
                  {d.rights["check.use"] && l.wbs_code && (
                    <LineGate {...{ l, d, ctx }} />
                  )}
                  {l.reason && (
                    <p>
                      <s>{money(l.generated_paise)}</s> · {l.reason} ·{" "}
                      {l.updated_by}
                    </p>
                  )}
                  {canEdit && (
                    <button onClick={() => edit(l)}>{word("Edit line")}</button>
                  )}
                </article>
              ))}
              {ctx.hasPath("/bud/change") && d.rights["change.create"] && (
                <button onClick={() => ctx.change(node, 0)}>
                  {ctx.t("Budget change")}
                </button>
              )}
              {ctx.hasPath("/proj/wbs") && (
                <button
                  onClick={() => ctx.go("/proj/wbs", "All", "", d.projectId)}
                >
                  {word("Open in Projects")}
                </button>
              )}
            </aside>
          )}
        </>
      )}
      {split && <Strip m={m} part="rest" />}
      <RevisionTools {...{ d, ctx, canEdit }} />
      {line && (
        <Editor key={line.id || String(line.sheet)} {...{ line, d, ctx }} />
      )}
    </>
  );
}
