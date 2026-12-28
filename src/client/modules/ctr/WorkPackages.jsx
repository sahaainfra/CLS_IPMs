import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import {
  Files as SectionFiles,
  ScrollText as SectionScrollText,
} from "lucide-react";
import { useState } from "react";
import { say } from "../../../shared/words/say";
import { cash } from "../../../shared/rupees";
import { workComparisonType } from "../../../shared/subcontracts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { useServerData } from "../../platform/shell/useNavigation";
import { fullDate } from "../fin/words";
import { quantity } from "../proc/words";
import { useSend, paise, Shell } from "../proc/parts";
import "./workPackages.css";
const root = "/ctr/work-rfqs";
const money = (v) => (v == null ? "—" : cash(v));
const pct = (n) =>
  n == null
    ? "—"
    : n.toLocaleString("en-IN", { maximumFractionDigits: 2 }) + "%";
const state = (x) => x[0] + x.slice(1).toLowerCase();
export default function WorkPackages({ route, scope, actor, go }) {
  const t = (k) => say(actor.language, k),
    [rev, refresh] = useState(0),
    reload = () => refresh((n) => n + 1);
  const compare = route.q === "comparisons",
    create = route.q === "new";
  const path = compare ? "proc/comparisons" : "proc/rfqs";
  const endpoint = create
    ? path + "/start"
    : route.id
      ? path + "/" + encodeURIComponent(route.id)
      : path;
  const { data, error } = useServerData(
    true,
    endpoint,
    "",
    route.id && !create
      ? {}
      : {
          kind: "WORK",
          projectId: scope || "all",
          page: route.listParams?.page || 1,
        },
    String(rev),
    true,
  );
  const open = (q, id = "", project = scope, page = 1) =>
    go(root, "All", id, project, page === 1 ? { q } : { q, page });
  const title = t(
    compare ? "Work comparisons" : create ? "New work RFQ" : "Work RFQs",
  );
  const back = () =>
    route.id || create
      ? open(compare ? "comparisons" : "rfqs")
      : go("/ctr/sub");
  const props = { actor, t, data, reload, open, projectId: scope };
  if (data && route.id && (create || data.kind !== "WORK"))
    return <Shell {...{ title, back, t }} error={{ state: "missing" }} />;
  if (!data) return <Shell {...{ title, back, error, t }} />;
  return (
    <div className="workPackages">
      <PageHeader
        t={t}
        title={
          route.id
            ? data.reference +
              " · " +
              t(compare ? "Work comparison" : "Work RFQ")
            : title
        }
        status={route.id ? t(state(data.state)) : undefined}
        back={back}
      />
      {!route.id && !create ? (
        <List key={scope} {...props} compare={compare} />
      ) : create ? (
        <NewPackage key={scope} {...props} />
      ) : compare ? (
        <Comparison key={data.id} {...props} />
      ) : (
        <Request key={data.id} {...props} />
      )}
    </div>
  );
}
function List({ t, data, open, compare, projectId }) {
  const [selected, pick] = useState(
    projectId && projectId !== "all" ? projectId : data.projects[0]?.code,
  );
  return (
    <>
      <div className="workButtons">
        <DeskTabs>
          <button aria-pressed={!compare} onClick={() => open("rfqs")}>
            {t("Work RFQs")}
          </button>
          <button aria-pressed={compare} onClick={() => open("comparisons")}>
            {t("Work comparisons")}
          </button>
        </DeskTabs>
        {data.canCreate && !compare && (
          <>
            {data.projects.length > 1 && (
              <select
                aria-label={t("Project")}
                value={selected}
                onChange={(e) => pick(e.target.value)}
              >
                {data.projects.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            <button
              className="primary"
              onClick={() => open("new", "", selected)}
            >
              {t("New work RFQ")}
            </button>
          </>
        )}
      </div>
      <section className="panel workRegister">
        {!data.rows.length && <p>{t("No results")}</p>}
        {data.rows.map((r) => (
          <button
            key={r.id}
            className="workRow"
            onClick={() =>
              open(compare ? "comparisons" : "rfqs", r.id, r.projectId)
            }
          >
            <span>
              <strong>{r.reference}</strong> · {r.projectId}
            </span>
            <span>{r.scope}</span>
            <span>
              {t("Quotes")} {r.received} / {r.asked}
            </span>
            <span>{fullDate(r.closesOn)}</span>
            <span>{t(state(r.state))}</span>
          </button>
        ))}
      </section>
      {data.page.total > data.page.size && (
        <div className="workButtons">
          <button
            disabled={data.page.page === 1}
            onClick={() =>
              open(
                compare ? "comparisons" : "rfqs",
                "",
                projectId,
                data.page.page - 1,
              )
            }
          >
            {t("Previous")}
          </button>
          <span>
            {data.page.page} / {Math.ceil(data.page.total / data.page.size)}
          </span>
          <button
            disabled={data.page.page * data.page.size >= data.page.total}
            onClick={() =>
              open(
                compare ? "comparisons" : "rfqs",
                "",
                projectId,
                data.page.page + 1,
              )
            }
          >
            {t("Next")}
          </button>
        </div>
      )}
    </>
  );
}
const supply = {
  materials: "Free-issue materials",
  machines: "Our machines",
  water: "Water",
  power: "Power",
  measurement: "Measurement method",
};
function NewPackage({ t, data, open, projectId }) {
  const { send, busy, error } = useSend("proc/rfqs", t);
  const [selected, pick] = useState([]),
    [trade, setTrade] = useState("");
  const trades = [...new Set(data.firms.flatMap((f) => f.trades))];
  const codes = [
    ...new Set(
      data.boq.flatMap((r) =>
        r.wbsCode.split(".").map((_, i, a) => a.slice(0, i + 1).join(".")),
      ),
    ),
  ];
  return (
    <form
      className="workGrid"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const values = Object.fromEntries(
          Object.keys(supply).map((k) => [k, f.get(k)]),
        );
        send(
          "",
          "POST",
          {
            ...values,
            projectId,
            kind: "WORK",
            trade,
            scope: f.get("scope"),
            siteVisit: f.get("siteVisit"),
            closesOn: f.get("closesOn"),
            paymentDays: Number(f.get("paymentDays")),
            retentionBp: paise(f.get("retention")),
            advanceBp: paise(f.get("advance")),
            subcontractorIds: f.getAll("firm"),
            lines: selected.map((id) => ({
              boqLineId: id,
              budgetLineId: f.get(id + "-budget"),
              quantityMilli: Math.round(Number(f.get(id + "-quantity")) * 1000),
            })),
          },
          (r) => open("rfqs", r.id, projectId),
        );
      }}
    >
      <section className="panel workBlock">
        <h2>
          {t("Scope of work")} · {projectId}
        </h2>
        <label>
          {t("Scope")}
          <textarea name="scope" required />
        </label>
        <div className="workFields">
          <label>
            {t("Closing date")}
            <input name="closesOn" type="date" required />
          </label>
          <label>
            {t("Site visit")}
            <input name="siteVisit" type="date" />
          </label>
        </div>
        <h2>{t("BOQ items")}</h2>
        <label>
          {t("Select WBS")}
          <select
            value=""
            onChange={(e) => {
              const code = e.target.value;
              pick(
                data.boq
                  .filter(
                    (r) =>
                      r.wbsCode === code || r.wbsCode.startsWith(code + "."),
                  )
                  .map((r) => r.id),
              );
            }}
          >
            <option value="">{t("Select WBS")}</option>
            {codes.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {data.boq.map((r) => (
          <div key={r.id} className="workRule">
            <label className="tick">
              <input
                type="checkbox"
                checked={selected.includes(r.id)}
                onChange={(e) =>
                  pick(
                    e.target.checked
                      ? [...selected, r.id]
                      : selected.filter((id) => id !== r.id),
                  )
                }
              />
              {r.wbsCode} · {r.description} ·{" "}
              {quantity(r.quantityMilli, r.unit)}
            </label>
            {selected.includes(r.id) && (
              <div className="workFields">
                <label>
                  {t("Quantity")} · {r.unit}
                  <input
                    type="number"
                    name={r.id + "-quantity"}
                    min="0.001"
                    max={r.quantityMilli / 1000}
                    step="0.001"
                    defaultValue={r.quantityMilli / 1000}
                    required
                  />
                </label>
                <label>
                  {t("Budget line")}
                  <select name={r.id + "-budget"}>
                    {!r.budgets.length && (
                      <option value="">
                        {t("Not in the approved budget")}
                      </option>
                    )}
                    {r.budgets.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} · {b.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </div>
        ))}
      </section>
      <div className="workStack">
        <section className="panel workBlock">
          <h2>{t("Proposed terms")}</h2>
          {Object.entries(supply).map(([k, v]) => (
            <label key={k}>
              {t(v)}
              <input name={k} />
            </label>
          ))}
          <div className="workFields">
            {[
              ["retention", "Retention %"],
              ["advance", "Advance %"],
              ["paymentDays", "Payment days"],
            ].map(([k, v]) => (
              <label key={k}>
                {t(v)}
                <input
                  name={k}
                  type="number"
                  min="0"
                  max={k === "paymentDays" ? 3650 : 100}
                  step={k === "paymentDays" ? 1 : 0.01}
                />
              </label>
            ))}
          </div>
        </section>
        <section className="panel workBlock">
          <label>
            {t("Trade")}
            <select
              required
              value={trade}
              onChange={(e) => setTrade(e.target.value)}
            >
              <option value="">{t("Select")}</option>
              {trades.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          {data.firms
            .filter((f) => f.trades.includes(trade))
            .map((f) => (
              <label key={f.id} className="tick">
                <input type="checkbox" value={f.id} name="firm" />
                {f.name} · {t(state(f.state))}
              </label>
            ))}
          <p>
            {t("Attach drawings and specifications after saving the draft")}
          </p>
          {error}
          <button className="primary" disabled={busy || !selected.length}>
            {t("Save draft")}
          </button>
        </section>
      </div>
    </form>
  );
}
function Request({ data: d, actor, t, open, reload }) {
  const { send, busy, error } = useSend("proc/rfqs/" + d.id, t);
  return (
    <>
      <section className="panel workBlock">
        <h2>{d.scope}</h2>
        <p>
          {d.projectId} · {d.trade} · {t(state(d.state))} · {t("Closing date")}{" "}
          {fullDate(d.closesOn)}{" "}
          {d.siteVisit && " · " + t("Site visit") + " " + fullDate(d.siteVisit)}
        </p>
        {d.lines.map((l) => (
          <div className="workRule" key={l.id}>
            {l.wbsCode} · {l.description} · {quantity(l.quantityMilli, l.unit)}{" "}
            · {l.costCode}
          </div>
        ))}
        <DeskSection
          title={t("Proposed terms")}
          icon={SectionScrollText}
          initial={false}
        >
          <p>
            {t("Retention %")} {pct(d.retentionBp / 100)} · {t("Advance %")}{" "}
            {pct(d.advanceBp / 100)} · {t("Payment days")} {d.paymentDays}
          </p>
          {Object.entries(supply).map(
            ([k, v]) =>
              d[k] && (
                <p key={k}>
                  {t(v)} · {d[k]}
                </p>
              ),
          )}
        </DeskSection>
        <DeskSection
          title={t("Drawings and specifications")}
          icon={SectionFiles}
          initial={false}
        >
          <RecordFiles
            actor={actor}
            entityType="proc_rfqs"
            entityId={d.id}
            projectId={d.projectId}
            canAttach={d.canEdit && d.state !== "CLOSED"}
            language={actor.language}
          />
        </DeskSection>
        {error}
        <div className="workButtons">
          {d.canEdit && d.state === "DRAFT" && (
            <button
              className="primary"
              disabled={busy}
              onClick={() => send("/send", "POST", {}, reload)}
            >
              {t("Send")}
            </button>
          )}
          {d.canEdit && d.state === "SENT" && (
            <button
              disabled={busy}
              onClick={() => send("/close", "POST", {}, reload)}
            >
              {t("Close request")}
            </button>
          )}
          {d.comparisonId ? (
            <button onClick={() => open("comparisons", d.comparisonId)}>
              {t("Work comparison")}
            </button>
          ) : (
            d.canCompare &&
            d.state === "CLOSED" && (
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  send("/comparison", "POST", {}, (c) =>
                    open("comparisons", c.id),
                  )
                }
              >
                {t("Compare quotes")}
              </button>
            )
          )}
        </div>
      </section>
      <div className="workQuotes">
        {d.vendors.map((v) => (
          <Quote key={v.id} {...{ d, v, t, reload }} />
        ))}
      </div>
    </>
  );
}
function Quote({ d, v, t, reload }) {
  const { send, busy, error } = useSend("proc/rfqs/" + d.id + "/quotes", t);
  const [rates, change] = useState({});
  const q = v.quote,
    edit = d.state === "SENT" && d.canQuote && !q;
  const rate = (l) =>
    q ? q.lines.find((r) => r.lineId === l.id)?.ratePaise : rates[l.id];
  const sum = d.lines.reduce(
    (n, l) => n + Math.round(((rate(l) || 0) * l.quantityMilli) / 1000),
    0,
  );
  return (
    <form
      className="panel workBlock"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        send(
          "",
          "POST",
          {
            subcontractorId: v.id,
            gstRegistered: f.has("gst"),
            validTo: f.get("validTo"),
            mobilisationDays: Number(f.get("days")),
            manpower: Number(f.get("manpower")),
            machines: f.get("machines"),
            exceptions: f.get("exceptions"),
            lines: d.lines
              .filter((l) => rate(l))
              .map((l) => ({ lineId: l.id, ratePaise: rate(l) })),
          },
          reload,
        );
      }}
    >
      <h3>
        {v.name} · {t(state(v.state))}
      </h3>
      {d.lines.map((l) => (
        <label key={l.id}>
          {l.description}
          {edit ? (
            <input
              type="number"
              inputMode="decimal"
              step=".01"
              min=".01"
              onChange={(e) =>
                change({ ...rates, [l.id]: paise(e.target.value) })
              }
            />
          ) : (
            <strong>{rate(l) ? money(rate(l)) : t("Not quoted")}</strong>
          )}
        </label>
      ))}
      <b>
        {t("Total")} ·{" "}
        {d.lines.every((l) => rate(l)) ? money(sum) : t("Not quoted")}
      </b>
      {edit ? (
        <>
          <label>
            {t("Valid until")}
            <input type="date" name="validTo" required />
          </label>
          <label>
            {t("Mobilisation days")}
            <input type="number" name="days" min="0" required />
          </label>
          <label>
            {t("Manpower")}
            <input type="number" name="manpower" min="0" required />
          </label>
          <label>
            {t("Machines")}
            <input name="machines" />
          </label>
          <label>
            {t("Exceptions")}
            <textarea name="exceptions" />
          </label>
          <label className="tick">
            <input type="checkbox" name="gst" />
            {t("GST registered")}
          </label>
          {error}
          <button disabled={busy}>{t("Save quote")}</button>
        </>
      ) : (
        q && (
          <p>
            {t("Valid until")} {fullDate(q.validTo)} · {q.mobilisationDays}{" "}
            {t("Mobilisation days")} · {t("Manpower")} {q.manpower} ·{" "}
            {q.machines} · {q.exceptions} · {t("GST registered")}{" "}
            {t(q.gstRegistered ? "Yes" : "No")}
          </p>
        )
      )}
    </form>
  );
}

function Margin({ row, t }) {
  return row.marginPaise == null ? null : (
    <span className={row.negative ? "workLoss" : ""}>
      {row.negative && <strong>{t("Negative margin")} · </strong>}
      <b>{money(row.marginPaise)}</b>{" "}
      {row.marginPct != null && <small>{pct(row.marginPct)}</small>}
    </span>
  );
}
function Offer({ offer: o, t }) {
  return o.rank == null ? (
    t("Not quoted")
  ) : (
    <>
      <b>{money(o.ratePaise)}</b>{" "}
      <small>
        {t("Rank")} {o.rank}
      </small>
    </>
  );
}
function Matrix({ d, t }) {
  const phone = usePhone(1023),
    [all, show] = useState(false);
  const client = d.canSeeCost && d.itemRate;
  if (phone)
    return (
      <>
        {d.lines.map((l) => (
          <div className="workRule" key={l.id}>
            <strong>{l.description}</strong> ·{" "}
            <b>{quantity(l.quantityMilli, l.unit)}</b>
            <div className="workPair">
              <span>
                {t("Chosen rate")} <Offer offer={l.pick} t={t} />
              </span>
              <span>
                {t("Budget rate")} <b>{money(l.budgetRatePaise)}</b>
              </span>
            </div>
            {client && (
              <div className="workPair">
                <span>
                  {t("Client rate")} <b>{money(l.clientRatePaise)}</b>
                </span>
                <span>
                  {t("Margin")} <Margin row={l} t={t} />
                </span>
              </div>
            )}
            {all &&
              l.offers.map((o, i) => (
                <div className="workPair" key={o.vendorId}>
                  <span>{d.vendors[i].name}</span>
                  <span>
                    <Offer offer={o} t={t} />
                  </span>
                </div>
              ))}
          </div>
        ))}
        <button aria-expanded={all} onClick={() => show(!all)}>
          {t(all ? "Hide all quotes" : "Show all quotes")}
        </button>
      </>
    );
  return (
    <div className="workMatrix">
      <table>
        <thead>
          <tr>
            <th>
              {t("BOQ item")} · {t("Quantity")}
            </th>
            {d.vendors.map((v) => (
              <th
                key={v.id}
                className={v.id === d.chosenId ? "num workPick" : "num"}
              >
                {v.name}
              </th>
            ))}
            <th className="num">{t("Budget rate")}</th>
            {client && (
              <>
                <th className="num">{t("Client rate")}</th>
                <th className="num">{t("Margin")}</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {d.lines.map((l) => (
            <tr key={l.id}>
              <th>
                {l.description}
                <small>
                  {l.wbsCode} · <b>{quantity(l.quantityMilli, l.unit)}</b>
                </small>
              </th>
              {l.offers.map((o) => (
                <td
                  key={o.vendorId}
                  className={o.vendorId === d.chosenId ? "num workPick" : "num"}
                >
                  <Offer offer={o} t={t} />
                </td>
              ))}
              <td className="num">{money(l.budgetRatePaise)}</td>
              {client && (
                <>
                  <td className="num">{money(l.clientRatePaise)}</td>
                  <td className="num">
                    <Margin row={l} t={t} />
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th>{t("Total")}</th>
            {d.vendors.map((v) => (
              <td
                key={v.id}
                className={v.id === d.chosenId ? "num workPick" : "num"}
              >
                {v.totalPaise == null ? t("Not quoted") : money(v.totalPaise)}
              </td>
            ))}
            <td className="num">—</td>
            {client && (
              <>
                <td className="num">{money(d.clientPaise)}</td>
                <td className="num">
                  <Margin row={d} t={t} />
                </td>
              </>
            )}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function Decision({ d, t, reload }) {
  const { send, busy, error } = useSend("proc/comparisons/" + d.id, t);
  const [id, choose] = useState(d.chosenId),
    [reason, explain] = useState(d.reason || "");
  const dirty = id !== d.chosenId || reason !== (d.reason || "");
  const higher =
    d.vendors.find((v) => v.id === id).totalPaise >
    Math.min(
      ...d.vendors.filter((v) => v.totalPaise != null).map((v) => v.totalPaise),
    );
  return (
    <section className="panel workBlock">
      <h2>{t("Chosen subcontractor")}</h2>
      {d.canEdit ? (
        <form
          className="workStack"
          onSubmit={(e) => {
            e.preventDefault();
            if (dirty)
              send(
                "",
                "PATCH",
                { version: d.version, subcontractorId: id, reason },
                reload,
              );
            else if (!d.blocked)
              send("/submit", "POST", {}, () => {
                window.scrollTo(0, 0);
                reload();
              });
          }}
        >
          <select
            aria-label={t("Chosen subcontractor")}
            value={id}
            onChange={(e) => {
              choose(e.target.value);
              explain("");
            }}
          >
            {d.vendors.map((v) => (
              <option key={v.id} value={v.id} disabled={v.totalPaise == null}>
                {v.name} ·{" "}
                {v.totalPaise == null ? t("Not quoted") : money(v.totalPaise)}
              </option>
            ))}
          </select>
          <label>
            {t("Reason")}
            {higher && " · " + t("At least 10 characters")}
            <textarea
              rows={2}
              required={higher}
              minLength={higher ? 10 : 0}
              maxLength={2000}
              value={reason}
              onChange={(e) => explain(e.target.value)}
            />
          </label>
          {error}
          <button
            className="primary"
            disabled={busy || (!dirty && !!d.blocked)}
          >
            {t(
              dirty
                ? "Save choice"
                : d.state === "RETURNED"
                  ? "Resubmit"
                  : "Submit for approval",
            )}
          </button>
        </form>
      ) : (
        <>
          <strong>
            {d.chosen} · {money(d.amountPaise)}
          </strong>
          {d.reason && <p>{d.reason}</p>}
        </>
      )}
    </section>
  );
}
function Comparison({ data: d, actor, t, reload, open }) {
  const [printing, print] = useState(false);
  const f = d.vendors.find((v) => v.id === d.chosenId);
  return (
    <>
      <section className="panel workBlock">
        <div className="workPair">
          <h2>
            {d.projectId} · {d.rfq.scope}
          </h2>
          <div className="workButtons">
            <button onClick={() => open("rfqs", d.rfq.id, d.projectId)}>
              {d.rfq.reference}
            </button>
            <button onClick={() => print(true)}>{t("Print")}</button>
          </div>
        </div>
        <div className="workPair">
          <span>
            {t("Lowest")} · {d.lowest}
          </span>
          <strong>
            {d.chosen} · <b>{money(d.amountPaise)}</b>
          </strong>
        </div>
        {d.canSeeCost && d.itemRate && (
          <div className="workPair">
            <span>
              {t("Client amount")} <b>{money(d.clientPaise)}</b>
            </span>
            <span>
              {t("Margin")} <Margin row={d} t={t} />
            </span>
          </div>
        )}
        {!d.itemRate && (
          <p>{t("No client rate. Compare with the budget rate.")}</p>
        )}
        {d.gates.map((g) => (
          <div key={g.id} className="workGate">
            <div className="workPair">
              <strong>
                {g.query.wbsCode} · {t(g.words)}
              </strong>
              <span>
                {t("Budget")} <b>{money(g.budgetPaise)}</b> ·{" "}
                <b>{pct(g.usagePct)}</b>
              </span>
            </div>
            <div className="workPair">
              <span>
                {t("Chosen amount")} <b>{money(g.amountPaise)}</b>
              </span>
              <span>
                {t("Balance|remaining")} <b>{money(g.balancePaise)}</b>
              </span>
            </div>
            <small>
              {g.revision}
              {g.waiting &&
                " → " + g.waiting.reference + " · " + g.waiting.name}
            </small>
          </div>
        ))}
        {d.blocked && (
          <p role="alert" className="workLoss">
            {f.state === "SUBMITTED" ? (
              <>
                {t("Waiting for the subcontractor's registration")} ·{" "}
                {f.reference}{" "}
                {f.waiting.length > 0 && t("with") + " " + f.waiting.join(", ")}
              </>
            ) : (
              t(d.blocked)
            )}
          </p>
        )}
        <Matrix d={d} t={t} />
      </section>
      <div className="workGrid">
        <section className="panel workBlock">
          <h2>{t("Technical points")}</h2>
          {d.vendors.map((v) => (
            <div className="workRule" key={v.id}>
              <strong>{v.name}</strong> · {v.band || t("New")} ·{" "}
              {t(v.compliance === v.state ? state(v.state) : v.compliance)}
              <p>
                {t("Open NCRs")} {v.openNcrs ?? "—"} · {t("Live orders")}{" "}
                {v.liveOrders}{" "}
                {v.loadPaise != null && <b>{money(v.loadPaise)}</b>}
              </p>
              {v.quote && (
                <p>
                  {t("Valid until")} {fullDate(v.quote.validTo)} ·{" "}
                  {t("Manpower")} {v.quote.manpower} · {t("Mobilisation days")}{" "}
                  {v.quote.mobilisationDays} · {t("GST registered")}{" "}
                  {t(v.quote.gstRegistered ? "Yes" : "No")} {v.quote.machines}{" "}
                  {v.quote.exceptions}
                </p>
              )}
            </div>
          ))}
        </section>
        <div className="workStack">
          <Decision key={d.id + ":" + d.version} {...{ d, t, reload }} />
          {d.protocol && (
            <section className="panel padBox">
              <ApprovalProtocol
                docType={workComparisonType}
                docId={d.id}
                language={actor.language}
                onChange={reload}
              />
            </section>
          )}
        </div>
      </div>
      {printing && (
        <PrintSheet
          path={"proc/comparisons/" + d.id + "/pdf"}
          fileName={d.reference + ".pdf"}
          language={actor.language}
          close={() => print(false)}
          t={t}
        />
      )}
    </>
  );
}
