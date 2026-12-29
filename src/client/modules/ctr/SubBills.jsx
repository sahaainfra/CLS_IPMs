import { useState } from "react";
import { say } from "../../../shared/words/say";
import { day } from "../../../shared/words/format";
import { api } from "../../platform/api/client";
import { ownerKey } from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { subBillType } from "../../../shared/subcontracts";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { SubHistory, SubProtocol } from "./SubProtocol";
import { money, pct, stateText } from "./OrderList";
import { qty } from "./MeasurementEntry";
import { Abstract, Adjustments, Invoice, Totals, figures } from "./BillDetails";
import "./measurements.css";
import "./subBills.css";

const base = "ctr/sub-bills",
  path = "/" + base,
  create = path + "/new";
const filters = {
  "": "All",
  WAITING: "Waiting with me",
  DUE: "Approved and due",
  HOLD: "On hold",
  RETURNED: "Sent back",
};
const status = (b) =>
  b.paid
    ? b.paid >= (b.net ?? b.figures.net)
      ? "Paid"
      : "Paid in part"
    : b.workflow === "RETURNED"
      ? "Sent back"
      : stateText(b.state);
function Lines({ lines, t, go, project, selected = null }) {
  return (
    <section className="panel padBox jmsStack">
      <h2>{t(selected ? "Ready to bill" : "Measurements")}</h2>
      {!lines.length && <p>{t("No records")}</p>}
      {lines.map((x) => (
        <div key={x.id} className="raLine">
          {selected ? (
            <label className="jmsCheck">
              <input
                type="checkbox"
                name="line"
                value={x.id}
                defaultChecked={selected.includes(x.id)}
              />
              {x.reference} · {x.description}
            </label>
          ) : (
            <button
              onClick={() =>
                go("/ctr/measurements", "All", x.measurementId, project)
              }
            >
              {x.reference} · {x.description}
            </button>
          )}
          <div className="jmsSplit">
            <span>
              {qty(x.quantity, x.unit)} × {money(x.rate)}{" "}
              {x.partBp !== 10000 && pct(x.partBp / 100)}
            </span>
            <b>{money(x.amount)}</b>
          </div>
          {x.reason && <small>{x.reason}</small>}
        </div>
      ))}
    </section>
  );
}
function Entry({ d, b, t, go, actor, dates, project, refresh }) {
  const order = b?.workOrderId || d.order?.id,
    input = b?.figures.input,
    invoice = input?.invoice || {};
  const [f, preview] = useState(b?.figures),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [saved, remember] = useState(b),
    [kind, choose] = useState(input?.kind || "RA");
  const [print, show] = useState(false);
  const [upload, cache] = useState(null);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    lock(true);
    fail("");
    const action = e.nativeEvent.submitter?.value || "preview",
      v = new FormData(e.currentTarget);
    const paise = (k) => (v.get(k) ? Math.round(Number(v.get(k)) * 100) : null);
    try {
      const file = v.get("file");
      let fileId = invoice.fileId;
      if (file instanceof File && file.size && action !== "preview") {
        const current =
          upload?.file === file
            ? upload
            : {
                file,
                id: (
                  await sendFile({
                    file,
                    owner: ownerKey(actor),
                    key: crypto.randomUUID(),
                    facts: { projectId: project, purpose: "OTHER" },
                  })
                ).id,
              };
        cache(current);
        fileId = current.id;
      }
      const body = {
        workOrderId: order,
        projectId: project,
        lineIds: v.getAll("line"),
        kind: v.get("kind"),
        variation: v.has("variation"),
        version: saved?.version,
        billedOn: input?.billedOn,
        invoice: {
          number: String(v.get("invoice")).trim(),
          date: v.get("date"),
          fileId,
          ...Object.fromEntries(Object.keys(figures).map((k) => [k, paise(k)])),
        },
        otherPaise: paise("other") || 0,
        reason: String(v.get("reason")).trim(),
      };
      if (action === "preview") {
        preview(
          await api(base + "/preview", {
            method: "POST",
            body: { ...body, billId: saved?.id },
          }),
        );
        return;
      }
      const next = await api(base + (saved ? "/" + saved.id : ""), {
        method: saved ? "PATCH" : "POST",
        body,
      });
      remember(next);
      preview(next.figures);
      if (action === "submit")
        await api(base + "/" + next.id + "/submit", {
          method: "POST",
          body: { version: next.version },
        });
      refresh();
      go(path, "All", next.id, project);
    } catch (err) {
      fail(err.message);
    } finally {
      lock(false);
    }
  }
  const info = { t, b: saved, f, go, dates };
  return (
    <>
      {saved && (
        <div className="jmsSplit">
          <b>
            {saved.party} · {saved.order} · {t("RA")} {saved.running}
          </b>
          <button onClick={() => show(true)}>{t("Print")}</button>
        </div>
      )}
      {print && (
        <PrintSheet
          path={base + "/" + saved.id + "/print"}
          fileName={saved.reference + ".pdf"}
          language={actor.language}
          t={t}
          close={() => show(false)}
        />
      )}
      {b?.updated && <b>{t("Updated from source")}</b>}
      {b?.warning && <b role="alert">{t(b.warning)}</b>}
      {b?.figures.remark && (
        <b className="jmsWarning">
          {t("Sent back")} · {b.figures.remark}
        </b>
      )}
      {saved?.protocol && (
        <SubProtocol
          docType={subBillType}
          docId={saved.id}
          language={actor.language}
          quiet
        />
      )}
      <form
        className="raColumns"
        onSubmit={submit}
        onChange={() => preview(null)}
      >
        <div className="jmsStack">
          <section className="panel padBox jmsFields">
            <label>
              {t("Bill kind")}
              <select
                name="kind"
                value={kind}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="RA">{t("RA bill")}</option>
                {d.available.some((x) => x.milestone) && (
                  <option value="MILESTONE">{t("Milestone")}</option>
                )}
                <option value="FINAL">{t("Final bill")}</option>
              </select>
            </label>
            {d.variation && (
              <label className="jmsCheck">
                <input
                  name="variation"
                  type="checkbox"
                  defaultChecked={input?.variation}
                />
                {t("Price variation")}
              </label>
            )}
          </section>
          <Lines
            {...{ go, t, project }}
            lines={d.available}
            selected={input?.lineIds || d.available.map((x) => x.id)}
          />
          <section className="panel padBox jmsFields">
            <label>
              {t("Other recovery")} (₹)
              <input
                name="other"
                type="number"
                min="0"
                step=".01"
                defaultValue={input?.otherPaise ? input.otherPaise / 100 : ""}
              />
            </label>
            <label>
              {t("Reason")}
              <input name="reason" defaultValue={input?.reason} />
            </label>
          </section>
        </div>
        <div className="jmsStack">
          <section className="panel padBox jmsStack">
            <h2>{t("Subcontractor invoice")}</h2>
            <div className="jmsFields">
              <label>
                {t("Invoice number")}
                <input name="invoice" defaultValue={invoice.number} />
              </label>
              <label>
                {t("Invoice date")}
                <input name="date" type="date" defaultValue={invoice.date} />
              </label>
              {Object.entries(figures).map(([key, label]) => (
                <label key={key}>
                  {t(label)} (₹)
                  <input
                    name={key}
                    type="number"
                    min="0"
                    step=".01"
                    defaultValue={
                      invoice[key] != null ? invoice[key] / 100 : ""
                    }
                  />
                </label>
              ))}
            </div>
            <label>
              {t("PDF or photo")}
              <input type="file" accept="application/pdf,image/*" name="file" />
            </label>
          </section>
          <div className="jmsActions">
            {[
              ["preview", "Preview"],
              ["save", "Save draft"],
              ["submit", "Submit"],
            ].map(([value, name]) => (
              <button
                type="submit"
                key={value}
                value={value}
                className={value === "submit" ? "primary" : ""}
                disabled={
                  busy || !order || (!d.available.length && kind !== "FINAL")
                }
              >
                {t(name)}
              </button>
            ))}
          </div>
          {error && <strong role="alert">{t(error)}</strong>}
        </div>
      </form>
      {f && (
        <>
          <Totals {...info} />
          <div className="raColumns">
            <div className="jmsStack">
              <Abstract {...info} />
              <Invoice {...info} />
            </div>
            <Adjustments {...info} />
          </div>
        </>
      )}
    </>
  );
}
function Bill({ b, t, go, dates, actor, refresh }) {
  const f = b.figures,
    p = b.protocol,
    phone = usePhone(),
    [tab, pick] = useState(phone ? "Deductions" : "Abstract"),
    [print, show] = useState(false);
  const [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [comment, note] = useState(""),
    [acceptDifference, accept] = useState(false);
  const info = { b, f, t, go, dates };
  const canAct = p?.canAct.includes("approve"),
    waiting = p?.waitingWith;
  async function act(action) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      await api("workflow/tasks/" + p.taskId + "/act", {
        method: "POST",
        body: {
          action,
          comment,
          acceptDifference,
        },
      });
      refresh();
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <div className="raScroll jmsStack">
        <div className="jmsSplit">
          <div>
            <h2>{b.party}</h2>
            {b.order} ·{" "}
            {t(
              f.input.kind === "FINAL"
                ? "Final bill"
                : f.input.kind === "MILESTONE"
                  ? "Milestone"
                  : "RA",
            )}{" "}
            {b.running} · {dates(b.day)}
          </div>
          <button onClick={() => show(true)}>{t("Print")}</button>
        </div>
        <Totals {...info} />
        {waiting && (
          <strong>
            {t("Waiting with")} · {waiting.names?.join(", ") || waiting.role}
          </strong>
        )}
        <DeskTabs>
          {[
            "Abstract",
            "Deductions",
            "Measurements",
            "Tax",
            "Protocol",
            "History",
          ].map((k) => (
            <button key={k} aria-pressed={k === tab} onClick={() => pick(k)}>
              {t(k)}
            </button>
          ))}
        </DeskTabs>
        {tab === "Abstract" && (
          <div className="raColumns">
            <Abstract {...info} />
            <Invoice {...info} />
          </div>
        )}
        {tab === "Deductions" && <Adjustments {...info} />}
        {tab === "Tax" && (
          <div className="raColumns">
            <Adjustments {...info} taxOnly />
            <Invoice {...info} />
          </div>
        )}
        {tab === "Measurements" && (
          <Lines lines={f.chosen} {...{ t, go }} project={b.projectId} />
        )}
        {tab === "Protocol" && (
          <ApprovalProtocol
            key={b.state + (p?.taskId ?? "")}
            docType={subBillType}
            docId={b.id}
            language={actor.language}
            quiet={!p?.canResubmit && !p?.canWithdraw}
            onChange={refresh}
          />
        )}
        {tab === "History" && (
          <SubHistory
            entityType="ctr_bills"
            entityId={b.id}
            language={actor.language}
          />
        )}
        {canAct && (
          <>
            {waiting?.role === "ACCMGR" && f.comparison.some((x) => x.open) && (
              <label className="jmsCheck">
                <input
                  type="checkbox"
                  checked={acceptDifference}
                  onChange={(e) => accept(e.target.checked)}
                />
                {t("Accept invoice difference")}
              </label>
            )}
            <label>
              {t("Remarks")}
              <input value={comment} onChange={(e) => note(e.target.value)} />
            </label>
            {error && <strong role="alert">{t(error)}</strong>}
          </>
        )}
      </div>
      {canAct && (
        <PhoneActionBar t={t}>
          <button disabled={busy} onClick={() => act("return")}>
            {t("Send back")}
          </button>
          <button
            className="primary"
            disabled={busy}
            onClick={() => act("approve")}
          >
            {t("Approve")}
          </button>
        </PhoneActionBar>
      )}
      {print && (
        <PrintSheet
          path={base + "/" + b.id + "/print"}
          fileName={b.reference + ".pdf"}
          language={actor.language}
          t={t}
          close={() => show(false)}
        />
      )}
    </>
  );
}
export default function SubBills({ route, actor, scope, go }) {
  const [rev, change] = useState(0),
    refresh = () => change((v) => v + 1),
    [offset, move] = useState(0),
    [statusKey, pick] = useState(""),
    [order, choose] = useState("");
  const t = (k) => say(actor.language, k),
    dates = (x) => (x ? day(x.slice(0, 10), actor.language) : "—");
  const entry = route.path === create,
    id = !entry && route.id;
  const { data: d, error } = useServerData(
    true,
    id ? base + "/" + id : base,
    id ? "" : scope || "all",
    id
      ? undefined
      : entry
        ? { entry: "1", workOrderId: route.id || "" }
        : { offset, status: statusKey, workOrderId: order },
    String(rev),
  );
  const b = id ? d : null,
    project = d?.projectId || d?.project || scope;
  const context = { b, d, project, t, go, dates, actor, refresh };
  return (
    <div className="jmsPage jmsStack raPage">
      <PageHeader
        title={b?.reference || t(entry ? "New bill" : "RA bills")}
        t={t}
        status={b ? t(status(b)) : null}
        back={() => go(entry || id ? path : "/ctr/sub", "All", "", project)}
      />
      {!d ? (
        <p role="status">{t(error?.message || "Loading…")}</p>
      ) : (
        <>
          {!id && (
            <div className="jmsActions">
              {(!scope || scope === "all") && (
                <select
                  aria-label={t("Project")}
                  value={project}
                  onChange={(e) => {
                    choose("");
                    move(0);
                    go(route.path, "All", "", e.target.value);
                  }}
                >
                  {d.projects.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label={t("Work order")}
                value={entry ? d.order?.id : order}
                onChange={(e) => {
                  move(0);
                  if (entry) go(create, "All", e.target.value, project);
                  else choose(e.target.value);
                }}
              >
                {!entry && <option value="">{t("All")}</option>}
                {d.orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.reference} · {o.title}
                  </option>
                ))}
              </select>
              {d.allowed && !entry && (
                <button
                  className="primary"
                  onClick={() => go(create, "All", order, project)}
                >
                  {t("New bill")}
                </button>
              )}
            </div>
          )}
          {entry || b?.editable ? (
            <Entry key={id || d.order?.id} {...context} />
          ) : id ? (
            <Bill {...context} />
          ) : (
            <>
              <DeskTabs>
                {Object.entries(filters).map(([k, v]) => (
                  <button
                    key={k}
                    aria-pressed={k === statusKey}
                    onClick={() => {
                      move(0);
                      pick(k);
                    }}
                  >
                    {t(v)}
                  </button>
                ))}
              </DeskTabs>
              {!d.rows.length && <p>{t("No records")}</p>}
              {d.rows.map((x) => (
                <button
                  className="panel jmsRecord"
                  key={x.id}
                  onClick={() => go(path, "All", x.id, project)}
                >
                  <span>
                    <b>
                      {x.reference} · {t("RA")} {x.running}
                    </b>
                    <small>
                      {x.workOrder} · {x.party}
                    </small>
                  </span>
                  <span>
                    {t("Gross")} {money(x.gross)}
                    <small>
                      {t("Net payable")} {money(x.net)}
                    </small>
                  </span>
                  <span>
                    <b>{t(status(x))}</b>
                    <small>
                      {t("Due date")} · {dates(x.due)}
                    </small>
                    {x.hold && (
                      <strong>
                        {t("Payment on hold")} · {t(x.hold)}
                      </strong>
                    )}
                  </span>
                </button>
              ))}
              {(offset > 0 || d.total > d.limit) && (
                <div className="jmsActions">
                  <button
                    disabled={!offset}
                    onClick={() => move(offset - d.limit)}
                  >
                    {t("Previous")}
                  </button>
                  <button
                    disabled={offset + d.limit >= d.total}
                    onClick={() => move(offset + d.limit)}
                  >
                    {t("Next")}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
