import { useRef, useState } from "react";
import {
  indentsPath,
  ordersPath,
  plansPath,
  planType,
} from "../../../shared/procurement";
import { cash } from "../../../shared/rupees";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fullDate } from "../fin/words";
import { monthTitle, procText, quantity } from "./words";
import "../fin/finance.css";
import "./proc.css";
const tones = {
  APPROVED: "Done",
  SUBMITTED: "Waiting",
  RETURNED: "Late",
  REJECTED: "Late",
  TO_INDENT: "Waiting",
  INDENTED: "Done",
  ORDERED: "Done",
  BLOCKED: "Late",
  NOT_IN_BUDGET: "Late",
  WAITING_ITEM_CODE: "Waiting",
};
const milli = (text) => Math.round(Number(text) * 1000);
// One request at a time, with one key until it succeeds.
function useSend(t) {
  const [busy, lock] = useState(false),
    [error, fail] = useState(""),
    key = useRef("");
  async function send(path, method, body, done) {
    lock(true);
    fail("");
    key.current ||= crypto.randomUUID();
    try {
      const data = await api("proc/purchase-plans" + path, {
        method,
        body,
        key: key.current,
      });
      key.current = "";
      done(data);
    } catch (e) {
      // A refused request may be corrected, so it is a new request.
      if (e.status) key.current = "";
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return { busy, send, error: error && <p role="alert">{t(error)}</p> };
}
export default function PurchasePlans(props) {
  const { actor, route, go, scope } = props,
    t = procText(actor.language);
  return route.id ? (
    <Plan key={route.id} {...props} t={t} />
  ) : (
    <Plans {...{ actor, route, go, scope, t }} />
  );
}
function Shell({ title, back, error, t }) {
  return (
    <div className="finMaster procPage">
      <PageHeader t={t} title={title} back={back} />
      {error ? (
        <ApiState error={error} t={t} />
      ) : (
        <div className="panel padBox" role="status">
          {t("Loading")}
        </div>
      )}
    </div>
  );
}
function Plans({ actor, route, go, scope, t }) {
  const phone = usePhone(),
    title = t("Purchase plan");
  const { data, error } = useServerData(
    true,
    "proc/purchase-plans",
    "",
    { projectId: scope || "all" },
    "",
    true,
  );
  if (!data) return <Shell {...{ title, error, t }} back={() => go("/proc")} />;
  const making = route.q === "new" && data.canEdit.length > 0;
  const start = data.canEdit.length > 0 && !making && (
    <button
      className="primary"
      onClick={() => go(plansPath, "All", "", scope, { q: "new" })}
    >
      {t("Plan a month")}
    </button>
  );
  const name = (code) => data.projects.find((p) => p.code === code)?.name;
  return (
    <div className="finMaster procPage">
      <PageHeader
        t={t}
        title={making ? t("Plan a month") : title}
        parent={making ? title : t("Procurement")}
        back={() => go(making ? plansPath : "/proc", "All", "", scope)}
        primary={start}
        phoneAction
      />
      {making ? (
        <Generate
          t={t}
          projects={data.projects.filter((p) => data.canEdit.includes(p.code))}
          done={(plan) => go(plansPath, "All", plan.id, scope)}
        />
      ) : data.rows.length ? (
        <TreeTable
          columns={[
            "Purchase plan",
            "Project",
            "Month",
            "Lines",
            "To indent",
            "Blocked",
            "Ordered",
            "Waiting with",
            "Status",
          ].map(t)}
          selected=""
          select={(id) => go(plansPath, "All", id, scope)}
          groups={[
            {
              id: "plans",
              label: "",
              flat: true,
              items: data.rows.map((p) => ({
                id: p.id,
                title: p.reference,
                detail: [
                  name(p.project),
                  monthTitle(p.month, actor.language),
                  p.blocked && p.blocked + " " + t("Blocked"),
                ]
                  .filter(Boolean)
                  .join(" · "),
                status: t(p.label),
                tone: tones[p.state],
                cells: [
                  name(p.project),
                  monthTitle(p.month, actor.language),
                  p.lines,
                  p.toIndent,
                  p.blocked,
                  p.ordered,
                  p.waitingWith.join(", ") || "—",
                  <span
                    key="status"
                    className={"status " + (tones[p.state] ?? "")}
                  >
                    {t(p.label)}
                  </span>,
                ],
              })),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">{t("No purchase plans yet")}</p>
      )}
      {phone && start && <PhoneActionBar t={t}>{start}</PhoneActionBar>}
    </div>
  );
}
function Generate({ projects, t, done }) {
  const { busy, send, error } = useSend(t);
  const [empty, choose] = useState(false);
  return (
    <form
      className="panel padBox fields finForm"
      onSubmit={(e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget));
        send(
          "/generate",
          "POST",
          { projectId: f.projectId, month: f.month, empty },
          done,
        );
      }}
    >
      <label>
        {t("Project")}
        <select name="projectId">
          {projects.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Month")}
        <input type="month" name="month" required />
      </label>
      <label className="finCheck wide">
        <input
          type="checkbox"
          checked={empty}
          onChange={(e) => choose(e.target.checked)}
        />
        {t("Start without the material plan")}
      </label>
      <small className="wide">
        {t(
          empty
            ? "The plan starts empty. You add its lines."
            : "The lines come from the approved material plan of the month.",
        )}
      </small>
      {error && <div className="wide">{error}</div>}
      <div className="wide finButtons">
        <button className="primary" disabled={busy}>
          {t("Generate")}
        </button>
      </div>
    </form>
  );
}
function Plan({ actor, route, go, scope, hasPath, t }) {
  const phone = usePhone(),
    lang = actor.language,
    [version, refresh] = useState(0),
    // The line that is changed, or "new".
    [open, edit] = useState(""),
    { busy, send, error: refused } = useSend(t);
  const { data, error } = useServerData(
    true,
    "proc/purchase-plans/" + route.id,
    "",
    undefined,
    String(version),
    true,
  );
  const back = () => go(plansPath, "All", "", scope);
  if (!data)
    return <Shell title={t("Purchase plan")} {...{ back, error, t }} />;
  const reload = () => {
    edit("");
    refresh((n) => n + 1);
  };
  const add = data.canEdit && !open && (
    <button key="add" onClick={() => edit("new")}>
      {t("Add a line")}
    </button>
  );
  const submit = data.canSubmit && !open && data.lines.length > 0 && (
    <button
      key="submit"
      className="primary"
      disabled={busy}
      onClick={() => send("/" + data.id + "/submit", "POST", {}, reload)}
    >
      {t("Submit")}
    </button>
  );
  const action = (l) => {
    const r = l.revision;
    if (r?.canAmend)
      return (
        <button
          type="button"
          onClick={() =>
            go("/bud/budget", "All", r.open?.id || r.budgetId, data.project, {
              q: [r.reasonType, r.wbsCode, r.item].join("~"),
            })
          }
        >
          {r.open
            ? t("Add to Rev") + " " + r.open.revision
            : t("Start a budget revision")}
        </button>
      );
    if (data.canIndent && l.state === "TO_INDENT")
      return (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            send(
              "/" + data.id + "/lines/" + l.id + "/indent",
              "POST",
              {},
              reload,
            )
          }
        >
          {t("Raise indent")}
        </button>
      );
    if (data.canEdit && !l.indent && !l.order)
      return (
        <button type="button" onClick={() => edit(l.id)}>
          {t("Change")}
        </button>
      );
    return null;
  };
  const papers = (l) =>
    [
      [l.indent, l.indentId, indentsPath],
      [l.order, l.orderId, ordersPath],
    ]
      .filter(([reference]) => reference)
      .map(([reference, id, path]) =>
        hasPath(path) ? (
          <button
            key={reference}
            type="button"
            className="finLink"
            onClick={() => go(path, "All", id, data.project)}
          >
            {reference}
          </button>
        ) : (
          <span key={reference}>{reference}</span>
        ),
      );
  const views = { data, action, papers, t };
  return (
    <div className="finMaster procPage">
      <PageHeader
        t={t}
        title={data.reference + " · " + monthTitle(data.month, lang)}
        parent={t("Purchase plan")}
        back={back}
        status={t(data.label)}
        primary={submit}
        secondary={add}
        phoneAction
      />
      {refused}
      {open && (
        <LineForm
          key={open}
          plan={data}
          line={data.lines.find((l) => l.id === open)}
          t={t}
          close={() => edit("")}
          done={reload}
        />
      )}
      {data.lines.length ? (
        phone ? (
          <LineCards {...views} />
        ) : (
          <LineTable {...views} />
        )
      ) : (
        <p className="panel padBox">{t("No lines yet")}</p>
      )}
      <Ceiling plan={data} version={version} t={t} />
      {data.state !== "DRAFT" && (
        <section className="panel padBox">
          <ApprovalProtocol
            docType={planType}
            docId={data.id}
            language={lang}
            onChange={reload}
          />
        </section>
      )}
      {phone && (add || submit) && (
        <PhoneActionBar t={t}>
          {add}
          {submit}
        </PhoneActionBar>
      )}
    </div>
  );
}
const State = ({ l, t }) => (
  <span className={"status " + tones[l.state]}>{t(l.label)}</span>
);
const OrderBy = ({ l, t }) =>
  l.orderBy ? (
    <>
      <span className="procDate">{fullDate(l.orderBy)}</span>
      {l.orderWord && <b className="procLate"> {t(l.orderWord)}</b>}
    </>
  ) : (
    t("Set the item category")
  );
function LineTable({ data, action, papers, t }) {
  return (
    <section className="panel padBox finRates procLines">
      <table>
        <thead>
          <tr>
            {[
              "Item",
              "Budget left",
              "Quantity",
              "Need by",
              "Lead days",
              "Order by",
              "Budget check",
              "Status",
            ].map((label) => (
              <th key={label} scope="col">
                {t(label)}
              </th>
            ))}
            <th aria-label={t("Action")} />
          </tr>
        </thead>
        <tbody>
          {data.lines.map((l) => (
            <tr key={l.id}>
              <th scope="row">
                {l.item}
                <small>
                  {l.wbsCode}
                  {l.itemCode && " · " + l.itemCode}
                </small>
                {l.note && <small>{l.note}</small>}
              </th>
              <td className="procFigures">
                {l.leftMilli === null ? "—" : quantity(l.leftMilli, l.unit)}
              </td>
              <td className="procFigures">
                {quantity(l.quantityMilli, l.unit)}
              </td>
              <td className="procDate">{fullDate(l.needBy)}</td>
              <td className="procFigures">{l.leadDays ?? "—"}</td>
              <td>
                <OrderBy l={l} t={t} />
              </td>
              <td>{l.gateWords ? t(l.gateWords) : "—"}</td>
              <td>
                <State l={l} t={t} /> {papers(l)}
              </td>
              <td>{action(l)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
function LineCards({ data, action, papers, t }) {
  return (
    <ul className="panel procCards">
      {data.lines.map((l) => (
        <li key={l.id}>
          <div>
            <b>{l.item}</b>
            <State l={l} t={t} />
          </div>
          <small>
            {quantity(l.quantityMilli, l.unit)} · {l.wbsCode}
          </small>
          <div>
            <span>
              {t("Order by")} <OrderBy l={l} t={t} />
            </span>
            {papers(l)}
            {action(l)}
          </div>
          {l.gateWords && <small>{t(l.gateWords)}</small>}
        </li>
      ))}
    </ul>
  );
}
// What the budget in force has, has ordered and has left of these materials.
function Ceiling({ plan, version, t }) {
  const { data } = useServerData(
    true,
    "bud/material-quantities",
    "",
    { projectId: plan.project },
    String(version),
    true,
  );
  const rows = (data?.rows ?? []).flatMap((r) => {
    const lines = plan.lines.filter((l) => l.budgetLineId === r.id);
    return lines.length
      ? [{ ...r, plan: lines.reduce((n, l) => n + l.quantityMilli, 0) }]
      : [];
  });
  if (!rows.length) return null;
  return (
    <section className="panel padBox">
      <h2>
        {t("Budget quantities")} · Rev {data.revision}
      </h2>
      <div className="finRates procLines">
        <table>
          <thead>
            <tr>
              {["Material", "Budget", "Committed", "Left", "This plan"]
                .concat("Budget rate")
                .map((label) => (
                  <th key={label} scope="col">
                    {t(label)}
                  </th>
                ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <th scope="row">
                  {r.item}
                  <small>{r.wbsCode}</small>
                </th>
                {[r.budgetMilli, r.committedMilli, r.leftMilli, r.plan].map(
                  (n, i) => (
                    <td className="procFigures" key={i}>
                      {quantity(n, r.unit)}
                    </td>
                  ),
                )}
                <td className="procFigures">{cash(r.ratePaise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function LineForm({ plan, line, t, close, done }) {
  const { busy, send, error } = useSend(t);
  // A line of the budget, or something the budget does not have.
  const [chosen, choose] = useState(plan.options.lines[0]?.id ?? "");
  const from = line ? null : plan.options.lines.find((l) => l.id === chosen);
  const path = "/" + plan.id + "/lines";
  function save(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)),
      common = {
        quantityMilli: milli(f.quantity),
        needBy: f.needBy,
        category: f.category,
        note: f.note,
      };
    if (line)
      return send(
        path + "/" + line.id,
        "PATCH",
        { ...common, version: line.version },
        done,
      );
    send(
      path,
      "POST",
      from
        ? {
            ...common,
            wbsCode: from.wbsCode,
            itemCode: from.itemCode ?? undefined,
            description: from.item,
          }
        : {
            ...common,
            wbsCode: f.wbsCode,
            itemCode: f.itemCode || undefined,
            description: f.description,
            unit: f.unit,
          },
      done,
    );
  }
  const unit = line?.unit ?? from?.unit;
  return (
    <form className="panel padBox fields finForm" onSubmit={save}>
      {line ? (
        <b className="wide">
          {line.item} · {line.wbsCode}
        </b>
      ) : (
        <label className="wide">
          {t("Budget line")}
          <select value={chosen} onChange={(e) => choose(e.target.value)}>
            {plan.options.lines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.item} · {l.wbsCode}
              </option>
            ))}
            <option value="">{t("Not in the budget")}</option>
          </select>
        </label>
      )}
      {!line && !from && (
        <>
          <label>
            {t("Item")}
            <input name="description" required maxLength={200} />
          </label>
          <label>
            {t("Item code, if it has one")}
            <input name="itemCode" maxLength={40} />
          </label>
          <label>
            {t("WBS code")}
            <input name="wbsCode" required maxLength={60} />
          </label>
          <label>
            {t("Unit")}
            <input name="unit" required maxLength={20} />
          </label>
        </>
      )}
      <label>
        {t("Quantity")}
        {unit && " (" + unit + ")"}
        <input
          name="quantity"
          type="number"
          inputMode="decimal"
          min="0.001"
          step="0.001"
          required
          defaultValue={line ? line.quantityMilli / 1000 : ""}
        />
      </label>
      <label>
        {t("Need by")}
        <input
          name="needBy"
          type="date"
          required
          defaultValue={line?.needBy ?? plan.month + "-01"}
        />
      </label>
      <label>
        {t("Item category")}
        <select name="category" defaultValue={line?.category ?? ""}>
          <option value="">{t("From the item")}</option>
          {plan.options.categories.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Note")}
        <input name="note" maxLength={500} defaultValue={line?.note ?? ""} />
      </label>
      {error && <div className="wide">{error}</div>}
      <div className="wide finButtons">
        {line && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              send(
                path + "/" + line.id,
                "PATCH",
                { version: line.version, removed: true },
                done,
              )
            }
          >
            {t("Remove")}
          </button>
        )}
        <button type="button" onClick={close}>
          {t("Cancel")}
        </button>
        <button className="primary" disabled={busy}>
          {t("Save")}
        </button>
      </div>
    </form>
  );
}
