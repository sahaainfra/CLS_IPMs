import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import {
  fuelBy,
  hireBases,
  priceBases,
  revisionType,
} from "../../../shared/procurement";
import { machineTypes } from "../../../shared/machineTypes";
import { cash } from "../../../shared/rupees";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { RevisionBadge } from "../../platform/workdesk/RevisionBadge";
import { RevisionCompare } from "../../platform/workdesk/RevisionCompare";
import { RevisionHistory } from "../../platform/workdesk/RevisionHistory";
import { StartRevisionSheet } from "../../platform/workdesk/StartRevisionSheet";
import { fullDate } from "../fin/words";
import { OrderForm } from "./OrderForm";
import { WorkForm } from "./WorkForm";
import { useSend } from "./parts";
import { quantity } from "./words";
const signed = (value, word) => (value < 0 ? "−" : "+") + word;
const plusCash = (paise) => signed(paise, cash(Math.abs(paise)));
// What stands in force, what waits, and what may be changed.
export function OrderChanges({ data, language, amended, reload, t }) {
  const phone = usePhone(),
    [ending, end] = useState(""),
    { busy, send, error } = useSend("proc/orders/" + data.id, t),
    { change: c } = data;
  const act = (key, label, className = "") => (
    <button
      key={key}
      className={className}
      disabled={busy}
      onClick={() => send("/" + key, "POST", {}, reload)}
    >
      {t(label)}
    </button>
  );
  const own = c?.canEdit && [
    <button key="edit" onClick={amended}>
      {t("Change the lines")}
    </button>,
    <button
      key="submit"
      className="primary"
      disabled={busy || c.gate.result === "Blocked"}
      onClick={() => send("/submit", "POST", {}, reload)}
    >
      {t("Submit")}
    </button>,
  ];
  if (
    !data.revision &&
    !c &&
    !["APPROVED", "ISSUED", "CLOSED", "CANCELLED"].includes(data.state)
  )
    return null;
  return (
    <section className="panel padBox procChanges" aria-label={t("Changes")}>
      <div className="procPapers">
        <RevisionBadge
          language={language}
          revision={{
            revNo: data.revision,
            status: "APPROVED_IN_FORCE",
            inForce: true,
          }}
        />
        {c?.revNo && (
          <RevisionBadge
            people
            language={language}
            revision={{
              revNo: c.revNo,
              status: c.state,
              waiting: c.state === "SUBMITTED",
              waitingWith: { names: c.waitingWith },
            }}
          />
        )}
        {data.canAmend && (
          <StartRevisionSheet
            entityType={revisionType}
            entityKey={data.id}
            language={language}
            label={t("Amend")}
            attachment={false}
            onStart={({ reasonType, reason }, key) =>
              api("proc/orders/" + data.id + "/amend", {
                method: "POST",
                body: { reasonType, reason },
                key,
              })
            }
            onCreated={amended}
          />
        )}
        {data.canClose && (
          <button onClick={() => end("CLOSE")}>{t("Short close")}</button>
        )}
        {data.canCancel && (
          <button onClick={() => end("CANCEL")}>{t("Cancel the order")}</button>
        )}
        {!phone && own}
        {c?.canDrop && act("withdraw-revision", "Withdraw")}
      </div>
      {c && (
        <div
          className="procGate"
          data-tone={c.gate.result === "Blocked" ? "Late" : "Waiting"}
        >
          <b>
            {t(c.title)} {t(c.sent ? "waiting" : "not sent yet")}
            {": "}
            {[
              ...c.quantities.map((q) =>
                signed(q.milli, quantity(Math.abs(q.milli), t(q.unit))),
              ),
              plusCash(c.changePaise),
            ].join(", ")}
          </b>
          <span>
            {c.reason}
            {c.gate.words && " · " + t(c.gate.words)}
          </span>
          {c.revNo && (
            <small>{t("The order shows the figures in force.")}</small>
          )}
        </div>
      )}
      {error}
      {phone && own && <PhoneActionBar t={t}>{own}</PhoneActionBar>}
      {ending && (
        <EndSheet
          key={ending}
          {...{ kind: ending, data, t }}
          close={() => end("")}
          done={reload}
        />
      )}
    </section>
  );
}
const endings = {
  CLOSE: ["Short close", "short-close", "What is still to come ends here."],
  CANCEL: ["Cancel the order", "cancel", "The whole order ends."],
};
// The reason, and what goes back to the budget and the indent.
function EndSheet({ kind, data, close, done, t }) {
  const ref = useRef(null),
    [title, path, note] = endings[kind],
    { busy, send, error } = useSend("proc/orders/" + data.id, t),
    { data: all, error: failed } = useServerData(
      true,
      "proc/orders/" + data.id + "/ending",
    ),
    gives = all?.[kind];
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="kitSheet"
      aria-label={t(title)}
      onClose={close}
    >
      <div className="heading">
        <h2>{t(title)}</h2>
        <button
          type="button"
          aria-label={t("Close")}
          onClick={() => ref.current.close()}
        >
          <X size={18} />
        </button>
      </div>
      <form
        className="sheetContents procEnd"
        onSubmit={(e) => {
          e.preventDefault();
          const { reason } = Object.fromEntries(new FormData(e.currentTarget));
          send("/" + path, "POST", { reason }, done);
        }}
      >
        <p>{t(note)}</p>
        {failed && <ApiState error={failed} t={t} />}
        {gives && (
          <div className="procTotals">
            <dl>
              {gives.lines.map((l) => (
                <div key={l.id}>
                  <dt>
                    {l.item} · {quantity(l.milli, t(l.unit))}
                  </dt>
                  <dd>{cash(l.paise)}</dd>
                </div>
              ))}
              <div>
                <dt>
                  <b>{t("Goes back to the budget")}</b>
                </dt>
                <dd>
                  <b>{cash(gives.paise)}</b>
                </dd>
              </div>
            </dl>
          </div>
        )}
        <label>
          {t("Reason")}
          <textarea
            name="reason"
            required
            minLength={10}
            maxLength={2000}
            rows={3}
          />
        </label>
        {error}
        <button className="primary" disabled={busy || !gives || gives.refused}>
          {t("Send for approval")}
        </button>
      </form>
    </dialog>
  );
}
// The lines of an open amendment, in the form of a draft order.
export function AmendForm({ data, close, saved, t }) {
  const { change: c } = data,
    { busy, send, error: refused } = useSend("proc/orders", t),
    { data: start, error } = useServerData(true, "proc/orders/start", "", {
      projectId: data.project,
      type: data.type,
    }),
    Form = data.type === "PO" ? OrderForm : WorkForm;
  return (
    <div className="finMaster procPage">
      <PageHeader
        t={t}
        title={data.reference + " · " + c.title}
        parent={t("Orders")}
        back={close}
        status={t(c.label)}
      />
      {!start ? (
        <div className="panel padBox">
          {error ? <ApiState error={error} t={t} /> : t("Loading")}
        </div>
      ) : (
        <Form
          {...{ type: data.type, data: start, busy, refused, close, t }}
          amend={new Set(data.lines.map((l) => l.id))}
          order={{
            ...c,
            project: data.project,
            paymentTerm: { id: c.paymentTermId },
          }}
          save={(body) =>
            send(
              "/" + data.id,
              "PATCH",
              { ...body, version: c.version, reason: c.reason },
              saved,
            )
          }
        />
      )}
    </div>
  );
}
const names = {
  amount: "Taxable value",
  totalPaise: "Total",
  paymentTerm: "Payment term",
  priceBasis: "Price basis",
  deliveryTerm: "Delivery term",
  terms: "Terms and conditions",
  name: "Item",
  wbsCode: "WBS code",
  unit: "Unit",
  quantityMilli: "Quantity",
  ratePaise: "Rate",
  gstCode: "GST",
  schedule: "Delivery schedule",
  detail: "Item",
  machineType: "Kind of machine",
  basis: "Hire basis",
  startDate: "Start date",
  endDate: "Until at least",
  operator: "Operator",
  fuelBy: "Fuel",
  idleRule: "Idle-time rule",
  mobilisationPaise: "Mobilisation charge",
  demobilisationPaise: "Demobilisation charge",
  vehicle: "Vehicle number",
  bodyMilli: "Body volume (m³)",
  measuredBy: "Measured by",
  measuredOn: "Measured on",
};
const written = (t) => (key, value, line) => {
  if (value === null || value === undefined) return "—";
  if (["amount", "totalPaise"].includes(key) || key.endsWith("Paise"))
    return cash(value);
  if (key.endsWith("Milli"))
    return quantity(value, key === "bodyMilli" ? "m³" : t(line.unit));
  if (key === "schedule")
    return value
      .map(
        (s) => fullDate(s.dueOn) + " " + quantity(s.quantityMilli, "").trim(),
      )
      .join(", ");
  if (["startDate", "endDate", "measuredOn"].includes(key))
    return fullDate(value);
  if (key === "operator") return t(value ? "By the vendor" : "By us");
  const known = {
    priceBasis: priceBases,
    fuelBy,
    machineType: machineTypes,
  }[key];
  if (key === "basis") return t(hireBases[value]?.label ?? value);
  return known ? t(known[value]) : String(value);
};
// The Revisions tab: the history, the compare and what ended the order.
export function OrderRevisions({ data, version, print, language, t }) {
  const { data: all, error } = useServerData(
    true,
    "proc/orders/" + data.id + "/revisions",
    "",
    undefined,
    String(version),
  );
  if (!all)
    return (
      <div className="panel padBox" role="status">
        {error ? <ApiState error={error} t={t} /> : t("Loading")}
      </div>
    );
  const show = written(t),
    { revisions: rows, endings } = all;
  return (
    <div className="procRevisions">
      {rows.length > 1 && (
        <RevisionCompare
          entityType={revisionType}
          entityKey={data.id}
          revisions={rows}
          language={language}
          path={(a, b) =>
            "/proc/orders/" +
            data.id +
            "/compare?" +
            new URLSearchParams({ from: a.revNo, to: b.revNo })
          }
          name={(key) => t(names[key] ?? key)}
          show={show}
        />
      )}
      <RevisionHistory
        entityType={revisionType}
        entityKey={data.id}
        revisions={rows}
        language={language}
        people
        format={cash}
      />
      {endings.length > 0 && (
        <ul className="panel procCards">
          {endings.map((e) => (
            <li key={e.id}>
              <div>
                <b>{t(e.title)}</b>
                <span className="status">{t(e.label)}</span>
              </div>
              <span>
                {t("Goes back to the budget")} {cash(e.paise)}
              </span>
              <small>
                {fullDate(e.on)} · {e.reason}
              </small>
            </li>
          ))}
        </ul>
      )}
      {rows
        .filter((r) => r.open)
        .map((r) => (
          <div key={r.id}>
            <button onClick={() => print(r.revNo)}>
              {t("Print")} {t("Rev " + r.revNo)}
            </button>
          </div>
        ))}
    </div>
  );
}
