import { useState } from "react";
import { cash } from "../../../shared/rupees";
import { StepBar } from "../../platform/workdesk/StepBar";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PayFacts, partName } from "./StaffCard";

const states = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  RETURNED: "Sent back",
  WITHDRAWN: "Withdrawn",
  REJECTED: "Rejected",
  APPROVED: "Approved",
};
// The word and a short bar for a list row.
export function StaffStatus({ approval, t }) {
  const step =
    approval.state === "SUBMITTED"
      ? approval.steps[approval.at]
      : states[approval.state];
  return (
    <small className="staffStatus">
      <span className="status">{t(approval.word)}</span>
      <span className="miniSteps" aria-hidden="true">
        {approval.steps.map((name, i) => (
          <span key={name} data-on={i <= approval.at || undefined} />
        ))}
      </span>
      {t(step)}
    </small>
  );
}
const toPaise = (text) => Math.round(Number(text || 0) * 100);
const rupees = (paise) => (paise ? String(paise / 100) : "");
export function usePay(start) {
  const [gross, setGross] = useState(rupees(start?.grossPaise)),
    [from, setFrom] = useState(start?.effectiveOn || ""),
    [parts, setParts] = useState(() =>
      Object.fromEntries(
        (start?.parts || []).map((p) => [p.code, rupees(p.amountPaise)]),
      ),
    );
  return { gross, setGross, from, setFrom, parts, setParts };
}
export function payBody(pay, components, joined = "") {
  const parts = components
    .map(({ code }) => ({ code, amountPaise: toPaise(pay.parts[code]) }))
    .filter((p) => p.amountPaise);
  if (!pay.gross && !parts.length) return null;
  return {
    grossPaise: toPaise(pay.gross),
    effectiveOn: pay.from || joined,
    parts,
  };
}
// The parts add up, or the project has no pay components yet.
export const payReady = (pay, components) =>
  toPaise(pay.gross) > 0 &&
  (!components.length ||
    components.reduce((n, c) => n + toPaise(pay.parts[c.code]), 0) ===
      toPaise(pay.gross));
export const partsOf = (components, project, day) =>
  components.filter(
    (c) => c.project === project && (!day || c.effectiveFrom <= day),
  );
export function PayFields({ pay, components, t, joined = "" }) {
  const total = components.reduce((n, c) => n + toPaise(pay.parts[c.code]), 0),
    left = toPaise(pay.gross) - total;
  const money = {
    type: "number",
    min: "0",
    step: "0.01",
    inputMode: /** @type {const} */ ("decimal"),
    autoComplete: "off",
  };
  return (
    <fieldset className="payEntry">
      <legend>{t("Pay")}</legend>
      <label>
        {t("Monthly gross pay")} (₹)
        <input
          {...money}
          name="gross"
          value={pay.gross}
          onChange={(e) => pay.setGross(e.target.value)}
        />
      </label>
      <label>
        {t("Pay from")}
        <input
          name="payFrom"
          type="date"
          value={pay.from || joined}
          onChange={(e) => pay.setFrom(e.target.value)}
        />
      </label>
      {components.map((c) => (
        <label key={c.code}>
          {t(partName(c.name))} (₹)
          <input
            {...money}
            name={"part-" + c.code}
            value={pay.parts[c.code] || ""}
            onChange={(e) =>
              pay.setParts({ ...pay.parts, [c.code]: e.target.value })
            }
          />
        </label>
      ))}
      <p role="status" className={left ? "warn" : ""}>
        {components.length
          ? t("Parts total") +
            " " +
            cash(total) +
            (left
              ? " · " +
                t(left > 0 ? "Still to share" : "Too much by") +
                " " +
                cash(Math.abs(left))
              : "")
          : t("No pay components are set for this project")}
      </p>
    </fieldset>
  );
}
function PayChange({ person, components, t, busy, save, close }) {
  const open = person.pay.open,
    pay = usePay(open || person.pay.current),
    [start] = useState(open?.effectiveOn || ""),
    list = partsOf(components, person.project, pay.from || start);
  return (
    <form
      className="fields"
      onSubmit={(e) => {
        e.preventDefault();
        save(
          "employees/" + person.id + "/pay",
          "POST",
          {
            projectId: person.project,
            pay: payBody(pay, list),
            reason: new FormData(e.currentTarget).get("reason"),
            version: open?.version,
          },
          () => close(true),
        );
      }}
    >
      <PayFields {...{ pay, t }} components={list} />
      <label>
        {t("Reason")}
        <input
          name="reason"
          required
          maxLength={200}
          defaultValue={open?.reason || ""}
        />
      </label>
      <div className="chips">
        <button className="primary" disabled={busy || !payReady(pay, list)}>
          {t("Submit for approval")}
        </button>
        <button type="button" onClick={() => close(false)}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}
export function StaffPay({
  person,
  components,
  t,
  language,
  busy,
  save,
  refresh,
}) {
  const [changing, change] = useState(false);
  const { approval, pay, papers } = person;
  // While it is with an approver the approval card below shows the pay.
  const entry = approval?.state !== "SUBMITTED" && pay?.entry;
  return (
    <section className="staffPay">
      {approval && (
        <>
          <p className="staffWaiting">
            <strong className="status">{t(approval.word)}</strong>
            {approval.state !== "SUBMITTED" && " " + t(states[approval.state])}
          </p>
          <StepBar steps={approval.steps.map(t)} current={approval.at} />
        </>
      )}
      {pay && (pay.current || entry || person.canChangePay) && (
        <>
          <div className="heading">
            <h2>{t("Pay")}</h2>
            {person.canChangePay && !changing && (
              <button onClick={() => change(true)}>{t("Change pay")}</button>
            )}
          </div>
          {(pay.current || entry) && (
            <dl className="facts staffFacts">
              <PayFacts pay={pay.current || entry} t={t} />
            </dl>
          )}
          {pay.open && (
            <p>
              {t("Change of pay")} · {cash(pay.open.grossPaise)} ·{" "}
              {t(pay.open.state === "SUBMITTED" ? approvalWord : "Sent back")}
            </p>
          )}
          {changing && (
            <PayChange
              {...{ person, components, t, busy, save }}
              close={(saved) => {
                change(false);
                if (saved) refresh();
              }}
            />
          )}
        </>
      )}
      {papers.map((p, i) => (
        <details key={p.id} open={i === 0 && p.state === "SUBMITTED"}>
          <summary>
            {t(p.kind)} · {t(states[p.state])}
          </summary>
          <ApprovalProtocol
            docType={p.docType}
            docId={p.id}
            language={language}
            onChange={refresh}
          />
        </details>
      ))}
    </section>
  );
}
const approvalWord = "Waiting for approval";
