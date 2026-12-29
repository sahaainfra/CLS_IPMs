import { useState } from "react";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { advanceType, retentionType } from "../../../shared/subcontracts";
import { SubProtocol } from "./SubProtocol";
import { money, pct, stateText } from "./OrderList";

const labels = {
  MOBILISATION: "Mobilisation advance",
  MATERIAL: "Material advance",
  MACHINERY: "Machinery advance",
  RETENTION: "Retention",
  SECURITY: "Security deposit",
  ADVANCE: "Advance",
};
export const typeName = (k) => labels[k] || k;
export const amount = (v, key = "amount") =>
  Math.round(Number(v.get(key)) * 100);
export function Amount({ t, value }) {
  return (
    <label>
      {t("Amount")} (₹)
      <input
        name="amount"
        type="number"
        step=".01"
        min=".01"
        defaultValue={value ? value / 100 : ""}
        required
      />
    </label>
  );
}
export function GuaranteePick({ t, dates, items, selected = "" }) {
  return (
    <label>
      {t("Bank guarantee")}
      <select name="guaranteeId" defaultValue={selected || ""}>
        <option value="">{t("None")}</option>
        {items.map((x) => (
          <option key={x.id} value={x.id}>
            {x.bank} · {x.number} · {money(x.amount)} · {dates(x.validTo)}
          </option>
        ))}
      </select>
    </label>
  );
}
export function NewPaper({ d, advance, form, close, t, dates, post, busy }) {
  const [id, select] = useState(form.order.id),
    o = d.rows.find((x) => x.id === id);
  const [kind, set] = useState(
    advance ? "MOBILISATION" : form.part?.kind || "RETENTION",
  );
  const part = o.parts.find(
    (l) => l.kind === kind && l.partId === form.part?.partId,
  );
  function send(e) {
    e.preventDefault();
    const v = new FormData(e.currentTarget);
    const body = {
      projectId: d.project,
      workOrderId: o.id,
      kind,
      amountPaise: amount(v),
      guaranteeId: v.get("guaranteeId") || null,
      partId: part?.partId,
      reason: v.get("reason"),
      evidence: v.get("evidence"),
    };
    post(advance ? "ctr/advances" : "ctr/retention-releases", body, true);
  }
  return (
    <form
      className="panel padBox jmsStack"
      aria-label={t(advance ? "New advance" : "New release")}
      onSubmit={send}
    >
      <h2>{t(advance ? "New advance" : "New release")}</h2>
      <div className="jmsFields">
        {advance ? (
          <>
            <label>
              {t("Work order")}
              <select value={id} onChange={(e) => select(e.target.value)}>
                {d.rows
                  .filter((x) => x.state !== "CLOSED")
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.reference} · {x.party}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              {t("Advance type")}
              <select value={kind} onChange={(e) => set(e.target.value)}>
                {Object.keys(o.limits).map((k) => (
                  <option value={k} key={k}>
                    {t(typeName(k))}
                  </option>
                ))}
              </select>
            </label>
            <b>
              {t("Maximum")} · {money(o.limits[kind])}
            </b>
            {kind !== "MOBILISATION" && (
              <label>
                {t("Items brought to site")}
                <input name="evidence" required />
              </label>
            )}
          </>
        ) : (
          <>
            <b>
              {o.reference} · {part.part} · {t(typeName(kind))}
            </b>
            <label>
              {t("Reason")}
              <input name="reason" />
            </label>
          </>
        )}
        <Amount t={t} value={part && Math.min(part.available, part.next)} />
        {(advance || d.against) && (
          <GuaranteePick
            key={o.id + kind}
            {...{ t, dates }}
            items={o.guarantees.filter(
              (x) => x.purpose === (advance ? "ADVANCE" : kind),
            )}
          />
        )}
      </div>
      <div className="jmsActions">
        <button type="button" onClick={close}>
          {t("Cancel")}
        </button>
        <button className="primary" disabled={busy}>
          {t("Save draft")}
        </button>
      </div>
    </form>
  );
}
export function Document({
  b,
  t,
  dates,
  post,
  advance,
  busy,
  error,
  language,
}) {
  const [missing, refuse] = useState(false);
  const [comment, note] = useState(""),
    p = b.protocol,
    c = b.checklist;
  const canAct = p?.canAct.includes("approve"),
    [printing, print] = useState(false);
  const act = (action) =>
    post("workflow/tasks/" + p.taskId + "/act", { action, comment });
  const submit = (e) => {
    e.preventDefault();
    const guaranteeId =
      new FormData(e.currentTarget).get("guaranteeId") || null;
    refuse(advance && !guaranteeId);
    if (advance && !guaranteeId) return;
    post(
      (advance ? "ctr/advances/" : "ctr/retention-releases/") +
        b.id +
        "/submit",
      { version: b.version, guaranteeId },
    );
  };
  return (
    <>
      <div className="raScroll jmsStack">
        <section className="panel padBox jmsStack">
          <div className="jmsSplit">
            <h2>
              {b.order.reference} · {b.order.party}
            </h2>
            <b>{money(b.amount)}</b>
          </div>
          <div className="jmsActions">
            <button type="button" onClick={() => print(true)}>
              {t("Print")}
            </button>
          </div>
          <div className="jmsSplit">
            {t(typeName(b.kind))}
            <b>
              {t(
                b.state === "APPROVED"
                  ? "Approved, to pay"
                  : stateText(b.state),
              )}
            </b>
          </div>
          {b.reason && <span>{b.reason}</span>}
          {b.remark && (
            <strong>
              {t("Sent back")} · {b.remark}
            </strong>
          )}
          {advance ? (
            <>
              <span>
                {t("Recovery per bill")} · {pct(c.rate / 100)}
              </span>
              <span>
                {t("Recover advance in full by")} · {pct(c.fullBy / 100)}
              </span>
              <span>
                {t("Annual advance interest")} · {pct(c.interest / 100)}
              </span>
              {(!c.covered || missing) && (
                <strong
                  role={missing ? "alert" : undefined}
                  className="jmsWarning"
                >
                  {t("Waiting for the bank guarantee")}
                </strong>
              )}
              {!c.approved && (
                <strong>{t("Waiting for work order approval")}</strong>
              )}
            </>
          ) : (
            <>
              <h2>{t("Release checklist")}</h2>
              <span>
                {c.part} · {t(c.rule)}
              </span>
              <div className="jmsSplit">
                {t("Defect liability period ends")}
                <strong>{dates(c.end)}</strong>
              </div>
              <div className="jmsSplit">
                {t("Due date")}
                <strong>{dates(c.due)}</strong>
              </div>
              <b>{t(c.ncr ? "Open NCR on this work order" : "No open NCR")}</b>
              <b>
                {t(c.recovery ? "Recovery pending" : "No recovery pending")}
              </b>
              {c.recovery && (
                <span>
                  {[
                    c.material && t("Material account"),
                    c.debit && t("Debit notes"),
                    c.advance && t("Advance"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
              {c.noDues?.needed && (
                <b className={c.noDues.approved ? undefined : "jmsWarning"}>
                  {t(
                    c.noDues.approved
                      ? "No-dues approved"
                      : "No-dues not approved",
                  )}
                  {c.noDues.reference && " · " + c.noDues.reference}
                </b>
              )}
              {c.against ? (
                <strong>{t("Against a bank guarantee")}</strong>
              ) : (
                !c.ready && (
                  <strong className="jmsWarning">
                    {t("Finance can approve from")} {dates(c.due)}
                  </strong>
                )
              )}
            </>
          )}
          {b.guarantees
            .filter((x) => x.id === b.guaranteeId)
            .map((x) => (
              <b key={x.id}>
                {x.bank} · {x.number} · {money(x.amount)} · {dates(x.validTo)}
              </b>
            ))}
          {b.editable && (
            <form className="jmsStack" onSubmit={submit}>
              {(advance || b.guarantees.length > 0) && (
                <GuaranteePick
                  {...{ t, dates }}
                  items={b.guarantees}
                  selected={b.guaranteeId}
                />
              )}
              <button className="primary" disabled={busy}>
                {t("Submit")}
              </button>
            </form>
          )}
        </section>
        {error && <b role="alert">{t(error)}</b>}
        <SubProtocol
          key={b.state + (p?.taskId ?? "")}
          docType={advance ? advanceType : retentionType}
          docId={b.id}
          language={language}
          quiet
        />
        {canAct && (
          <label>
            {t("Remarks")}
            <input value={comment} onChange={(e) => note(e.target.value)} />
          </label>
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
      {printing && (
        <PrintSheet
          path={
            (advance ? "ctr/advances/" : "ctr/retention-releases/") +
            b.id +
            "/print"
          }
          fileName={b.reference + ".pdf"}
          extra={{ format: "pdf" }}
          language={language}
          close={() => print(false)}
          t={t}
        />
      )}
    </>
  );
}
