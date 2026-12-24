import { useEffect, useState } from "react";
import {
  billKinds,
  billPath,
  billType,
  msme,
  paidModes,
} from "../../../shared/serviceBills";
import { visitPath } from "../../../shared/serviceVisits";
import { cash } from "../../../shared/rupees";
import { api } from "../../platform/api/client";
import { discard } from "../../platform/device/syncQueue";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState, FieldError } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { PhotoPicker } from "../../platform/workdesk/ScanPhotoSheet";
import { sendVisit, visitQueue } from "./api";
import { billTone } from "./ServiceBills";
import { Facts, Pictures, shown } from "./ServiceVisit";
import { ResultWord, shortDay } from "./ServiceVisits";

const root = "plant/service-bills";
const toPaise = (text) => Math.round(Number(text || 0) * 100),
  rupees = (n) => (n ? String(n / 100) : "");
const words = [
    "firmName",
    "firmGstin",
    "msme",
    "invoiceNo",
    "invoiceDate",
    "receivedOn",
    "dueOn",
    "spentBy",
    "purpose",
  ],
  figures = ["taxable", "cgst", "sgst", "igst", "rounding", "total"],
  shares = ["labour", "parts", "travel", "tax"];
const shareNames = {
  labour: "Labour (₹)",
  parts: "Parts (₹)",
  travel: "Visit or travel (₹)",
  tax: "Tax share (₹)",
};
const blankLine = (more = {}) => ({
  machineId: "",
  visitId: "",
  paperId: "",
  periodFrom: "",
  periodTo: "",
  labour: "",
  parts: "",
  travel: "",
  tax: "",
  recover: false,
  partReason: "",
  reason: "",
  ...more,
});
const lineForm = (l) => ({
  ...blankLine(),
  ...Object.fromEntries(
    Object.entries(l).filter(
      ([k, v]) => v != null && Object.hasOwn(blankLine(), k),
    ),
  ),
  ...Object.fromEntries(shares.map((k) => [k, rupees(l[k + "Paise"])])),
});
function toForm(b, start) {
  /** @type {Record<string,any>} */
  const form = {
    kind: b?.kind ?? "VISIT",
    lines: b?.lines.map(lineForm) ?? [blankLine(start.line)],
  };
  for (const k of words) form[k] = b?.[k] ?? start[k] ?? "";
  for (const k of figures) form[k] = rupees(b?.[k + "Paise"]);
  form.msme ||= "UNKNOWN";
  return form;
}
// The tax of a bill with one line is all on that machine.
function lineTax(form, l) {
  if (form.kind === "CASH") return 0;
  return form.lines.length === 1
    ? ["cgst", "sgst", "igst", "rounding"].reduce(
        (n, k) => n + toPaise(form[k]),
        0,
      )
    : toPaise(l.tax);
}
const lineTotal = (form, l) =>
  ["labour", "parts", "travel"].reduce((n, k) => n + toPaise(l[k]), 0) +
  lineTax(form, l);
function toBody(form) {
  const cashOnly = form.kind === "CASH",
    spent = form.lines.reduce((n, l) => n + lineTotal(form, l), 0),
    skip = cashOnly
      ? ["firmName", "firmGstin", "msme", "invoiceNo", "receivedOn", "dueOn"]
      : ["spentBy", "purpose"];
  return {
    kind: form.kind,
    ...Object.fromEntries(
      words.map((k) => [k, skip.includes(k) ? null : form[k] || null]),
    ),
    ...Object.fromEntries(
      figures.map((k) => [
        k + "Paise",
        cashOnly
          ? ["taxable", "total"].includes(k)
            ? spent
            : 0
          : toPaise(form[k]),
      ]),
    ),
    lines: form.lines.map((l) => ({
      machineId: l.machineId || null,
      ...(form.kind === "AMC"
        ? {
            paperId: l.paperId || null,
            periodFrom: l.periodFrom || null,
            periodTo: l.periodTo || null,
          }
        : { visitId: l.visitId || null }),
      labourPaise: toPaise(l.labour),
      partsPaise: toPaise(l.parts),
      travelPaise: toPaise(l.travel),
      taxPaise: lineTax(form, l),
      recover: l.recover,
      partReason: l.partReason || null,
      reason: l.reason || null,
    })),
  };
}
const options = (list, t) =>
  Object.entries(list).map(([value, label]) => (
    <option key={value} value={value}>
      {t(label)}
    </option>
  ));

// --- The entry: photo, figures, lines -------------------------------------
function Entry({ actor, t, project, choices, bill, start, saved }) {
  const phone = usePhone(),
    [id] = useState(() => bill?.id ?? crypto.randomUUID()),
    [form, set] = useState(() => toForm(bill, start)),
    [photo, hold] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(null),
    [queued, setQueued] = useState([]);
  const load = () => visitQueue(actor, id).then(setQueued, () => {});
  useEffect(() => {
    load();
    const done = () => {
      load();
      saved(id);
    };
    window.addEventListener("cls-file-queue", load);
    window.addEventListener("cls-files-synced", done);
    return () => {
      window.removeEventListener("cls-file-queue", load);
      window.removeEventListener("cls-files-synced", done);
    };
  }, [id, !!bill]);
  const cashOnly = form.kind === "CASH",
    many = form.lines.length > 1;
  const input = (key, more = {}) => ({
    name: key,
    value: form[key],
    onChange: (e) => set({ ...form, [key]: e.target.value }),
    ...more,
  });
  /** @type {import("react").InputHTMLAttributes<HTMLInputElement>} */
  const amount = {
    type: "number",
    step: "0.01",
    inputMode: "decimal",
  };
  const text = (label, key, more = {}, name = key) => (
    <label className={more.type ? "short" : undefined}>
      {t(label)}
      <input {...input(key, { maxLength: 200, ...more })} />
      <FieldError error={error} name={name} t={t} />
    </label>
  );
  const money = (label, key) =>
    text(
      label,
      key,
      key === "rounding" ? amount : { ...amount, min: "0" },
      key + "Paise",
    );
  const change = (i, next) =>
    set({
      ...form,
      lines: form.lines.map((l, n) => (n === i ? { ...l, ...next } : l)),
    });
  // The firm of the chosen visit is not typed again.
  const chooseVisit = (i, visitId) => {
    const visit = choices
      .flatMap((m) => m.visits)
      .find((v) => v.id === visitId);
    set({
      ...form,
      firmName: form.firmName || visit?.firm || "",
      firmGstin: form.firmGstin || visit?.firmGstin || "",
      lines: form.lines.map((l, n) => (n === i ? { ...l, visitId } : l)),
    });
  };
  async function run(action) {
    wait(true);
    fail(null);
    try {
      return await action();
    } catch (e) {
      fail(e);
      return null;
    } finally {
      wait(false);
    }
  }
  const sendPhoto = (attachment) =>
    sendVisit(
      actor,
      {
        id,
        path: root + "/" + id + "/files",
        method: "POST",
        body: { projectId: project },
      },
      attachment,
    );
  const save = () =>
    run(async () => {
      const body = { projectId: project, ...toBody(form) };
      const sent = await sendVisit(actor, {
        id,
        path: bill ? root + "/" + id : root,
        method: bill ? "PATCH" : "POST",
        body: bill ? { version: bill.version, ...body } : { id, ...body },
      });
      let kept = sent.queued;
      if (photo) {
        // The bill is saved. A photo that failed is added on its page.
        const file = await sendPhoto(photo).catch(() => ({}));
        kept ||= file.queued;
      }
      if (!kept) saved(id);
    });
  const receive = (attachment) =>
    bill
      ? run(async () => {
          if (!(await sendPhoto(attachment)).queued) saved(id);
        })
      : hold(attachment);
  const printed = toPaise(form.total),
    adds = ["taxable", "cgst", "sgst", "igst", "rounding"].reduce(
      (n, k) => n + toPaise(form[k]),
      0,
    ),
    split = form.lines.reduce((n, l) => n + lineTotal(form, l), 0);
  const label = cashOnly ? "Voucher photo" : "Bill photo";
  const saveButton = (
    <button
      className={bill?.canSubmit && !bill.holds.length ? "" : "primary"}
      type="submit"
      form="billEntry"
      disabled={busy || queued.length > 0}
    >
      {t("Save")}
    </button>
  );
  const sendButton = bill?.canSubmit && bill.files.length > 0 && (
    <button
      type="button"
      className="primary"
      disabled={busy || bill.holds.length > 0}
      onClick={() =>
        run(async () => {
          await api(root + "/" + id + "/submit", {
            method: "POST",
            body: { projectId: project },
          });
          saved(id);
        })
      }
    >
      {t("Submit for approval")}
    </button>
  );
  const actions = [
    ...(sendButton && !bill.holds.length ? [sendButton] : []),
    saveButton,
  ].map((node, i) => ({ ...node, key: String(i) }));
  const lineFields = (l, i) => {
    const machine = choices.find((m) => m.id === l.machineId),
      visit = machine?.visits.find((v) => v.id === l.visitId),
      held = (key) =>
        bill?.holds.some((h) => h.key === key && h.line === i) ?? false;
    const field = (label, key, more = {}) => (
      <label className={more.type ? "short" : "full"}>
        {t(label)}
        <input
          name={key}
          value={l[key]}
          maxLength={500}
          {...more}
          onChange={(e) => change(i, { [key]: e.target.value })}
        />
      </label>
    );
    return (
      <fieldset key={i} className="fields billLine">
        <label className="full">
          {t("Machine")}
          <select
            name="machineId"
            value={l.machineId}
            onChange={(e) =>
              change(i, {
                machineId: e.target.value,
                visitId: "",
                paperId: "",
              })
            }
          >
            <option value="">{t("Choose a machine")}</option>
            {choices.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </label>
        {form.kind === "AMC" ? (
          <>
            <label className="full">
              {t("AMC paper")}
              <select
                name="paperId"
                value={l.paperId}
                onChange={(e) => change(i, { paperId: e.target.value })}
              >
                <option value="" />
                {machine?.papers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>
            {field("From", "periodFrom", { type: "date" })}
            {field("To", "periodTo", { type: "date" })}
          </>
        ) : (
          <label className="full">
            {t("Visit")}
            <select
              name="visitId"
              value={l.visitId}
              onChange={(e) => chooseVisit(i, e.target.value)}
            >
              <option value="">{t("Visit not recorded yet")}</option>
              {machine?.visits.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title}
                </option>
              ))}
            </select>
          </label>
        )}
        {shares
          .filter((k) => k !== "tax" || (many && !cashOnly))
          .map((k) => (
            <label key={k} className="short">
              {t(shareNames[k])}
              <input
                name={k}
                {...amount}
                value={l[k]}
                onChange={(e) => change(i, { [k]: e.target.value })}
              />
            </label>
          ))}
        {visit?.payer === "OWNER" && (
          <label className="full billCheck">
            <input
              type="checkbox"
              name="recover"
              checked={l.recover}
              onChange={(e) => change(i, { recover: e.target.checked })}
            />
            {t("We pay and recover from the hire bill")}
          </label>
        )}
        {(l.partReason || held("TWICE")) &&
          field("Why the visit is billed again", "partReason")}
        {(l.reason || held("COVER")) &&
          field("Why it is charged under warranty or AMC", "reason")}
        <p className="full billLineTotal">
          {t("Line total")} <b>{cash(lineTotal(form, l))}</b>
          {many && (
            <button
              type="button"
              onClick={() =>
                set({ ...form, lines: form.lines.filter((_, n) => n !== i) })
              }
            >
              {t("Remove")}
            </button>
          )}
        </p>
      </fieldset>
    );
  };
  return (
    <form
      id="billEntry"
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {queued.map((item) => (
        <p className="panel padBox" role="status" key={item.key}>
          {t(item.blocked ? "Check queued entry" : "Queued for sync")}{" "}
          {item.blocked && (
            <button type="button" onClick={() => discard(item)}>
              {t("Discard")}
            </button>
          )}
        </p>
      ))}
      <div className="billEntry">
        <section className="panel padBox">
          <h2>{t(label)}</h2>
          <div className="visitPhoto">
            {bill ? (
              <Pictures
                t={t}
                files={bill.files}
                label={t("Invoice file")}
                refresh={() => saved(id)}
              />
            ) : photo ? (
              photo.photo ? (
                <img className="billPreview" src={photo.photo} alt={t(label)} />
              ) : (
                <b>{photo.file.name}</b>
              )
            ) : (
              <small>{t("No photo yet")}</small>
            )}
            <div className="chips">
              {[false, true].map((gallery) => (
                <PhotoPicker
                  key={String(gallery)}
                  gallery={gallery}
                  label={t(gallery ? "Gallery" : "Take photo")}
                  language={actor.language}
                  context={{ projectId: project, purpose: "OTHER" }}
                  receive={receive}
                />
              ))}
            </div>
          </div>
        </section>
        <section className="panel padBox">
          <h2>{t("Figures")}</h2>
          <div className="fields">
            <label className="full">
              {t("Kind of bill")}
              <select {...input("kind", { disabled: !!bill })}>
                {options(billKinds, t)}
              </select>
            </label>
            {cashOnly ? (
              <>
                {text("Who paid", "spentBy")}
                {text("Date paid", "invoiceDate", { type: "date" })}
                <label className="full">
                  {t("What for")}
                  <input {...input("purpose", { maxLength: 200 })} />
                  <FieldError error={error} name="purpose" t={t} />
                </label>
              </>
            ) : (
              <>
                {text("Firm", "firmName")}
                {text("Invoice number", "invoiceNo", { maxLength: 60 })}
                {text("Invoice date", "invoiceDate", { type: "date" })}
                {text("Received on", "receivedOn", { type: "date" })}
                {text("Due date", "dueOn", { type: "date" })}
                {text("GSTIN", "firmGstin", { maxLength: 15 })}
                <label className="short">
                  {t("MSME firm")}
                  <select {...input("msme")}>{options(msme, t)}</select>
                </label>
                {money("Taxable value (₹)", "taxable")}
                {money("CGST (₹)", "cgst")}
                {money("SGST (₹)", "sgst")}
                {money("IGST (₹)", "igst")}
                {money("Rounding (₹)", "rounding")}
                {money("Total (₹)", "total")}
                <small className="full">
                  {t("Tax as printed on the invoice")}
                </small>
                {printed > 0 && adds !== printed && (
                  <p className="full visitMissing" role="status">
                    {t("Taxable, tax and rounding must add up to the total")} ·{" "}
                    {cash(adds)}
                  </p>
                )}
              </>
            )}
          </div>
        </section>
        <section className="panel padBox stack">
          <h2>{t("Machine lines")}</h2>
          {form.lines.map(lineFields)}
          {!cashOnly && printed > 0 && split !== printed && (
            <p className="visitMissing" role="status">
              {t("Still to split")} {cash(printed - split)}
            </p>
          )}
          <button
            type="button"
            onClick={() =>
              set({
                ...form,
                lines: [
                  // The tax of the first machine is typed from now on.
                  ...form.lines.map((l) => ({
                    ...l,
                    tax: many ? l.tax : rupees(lineTax(form, l)),
                  })),
                  blankLine(),
                ],
              })
            }
          >
            {t("Add machine line")}
          </button>
          <FieldError error={error} name="lines" t={t} />
        </section>
      </div>
      {error && <p role="alert">{t(error.message)}</p>}
      {!phone && <div className="plantSave">{actions}</div>}
      <PhoneActionBar t={t}>{actions}</PhoneActionBar>
    </form>
  );
}

// --- The record -----------------------------------------------------------
const tones = { DONE: "Done", MISSING: "Late", WAITING: "Waiting" },
  toneWords = { DONE: "Done", MISSING: "Missing", WAITING: "Waiting" };
function Payment({ b, t }) {
  return (
    <section className="panel padBox billPayment">
      <h2>{t("Payment")}</h2>
      <ol className="billReady">
        {b.readiness.map((r) => (
          <li key={r.key} data-row={r.key}>
            <span>
              {t(r.label)}
              {(r.names.length > 0 || (r.state !== "DONE" && r.since)) && (
                <small>
                  {[
                    r.names.join(", "),
                    r.since && shortDay(r.since.slice(0, 10)),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              )}
            </span>
            <span className={"status " + tones[r.state]}>
              {t(toneWords[r.state])}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
function PmReason({ b, line, t, refresh }) {
  const [reason, set] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState(null);
  async function save(e) {
    e.preventDefault();
    wait(true);
    try {
      await api(root + "/" + b.id, {
        method: "PATCH",
        body: {
          projectId: b.projectId,
          version: b.version,
          pmReasons: [{ position: line.position, reason }],
        },
      });
      refresh();
    } catch (x) {
      fail(x);
      wait(false);
    }
  }
  return (
    <form className="fields" onSubmit={save}>
      <label className="full">
        {t("Project Manager's reason")}
        <input
          name="pmReason"
          required
          maxLength={500}
          value={reason}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="full">
          {t(error.message)}
        </p>
      )}
      <button className="primary full" disabled={busy}>
        {t("Save reason")}
      </button>
    </form>
  );
}
function Line({ b, line: l, t, go, refresh }) {
  const v = l.visit,
    holds = b.holds.filter((h) => h.line === l.position),
    see = b.canSeeCosts;
  return (
    <section className="panel padBox stack billRecordLine">
      <div className="heading">
        <h2>{l.machine}</h2>
        {see && <b>{cash(l.totalPaise)}</b>}
      </div>
      {holds.map((h) => (
        <p key={h.key} className="visitNote warn" role="note">
          {t(h.word)}
        </p>
      ))}
      {v?.cover.map((c) => (
        <p key={c.type} className="visitNote" role="note">
          {c.type === "WARRANTY"
            ? t("Under warranty till") + " " + shortDay(c.till)
            : t("AMC with") + " " + c.issuer + " · " + shortDay(c.till)}
        </p>
      ))}
      {v?.cameAgain && (
        <p className="visitNote warn" role="note">
          {t("Came again")}
        </p>
      )}
      {l.otherBills.length > 0 && (
        <p className="visitNote" role="note">
          {t("Also billed in")}{" "}
          {l.otherBills.map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() => go(billPath, "All", x.id, b.projectId)}
            >
              {x.number}
              {see && " · " + cash(x.totalPaise)}
            </button>
          ))}
        </p>
      )}
      <Facts
        t={t}
        rows={[
          ["Labour", see && l.labourPaise ? cash(l.labourPaise) : null],
          ["Parts", see && l.partsPaise ? cash(l.partsPaise) : null],
          [
            "Visit or travel",
            see && l.travelPaise ? cash(l.travelPaise) : null,
          ],
          ["Tax", see && l.taxPaise ? cash(l.taxPaise) : null],
          [
            "Visit",
            v && (
              <button
                type="button"
                onClick={() => go(visitPath, "All", v.id, b.projectId)}
              >
                {v.number}
              </button>
            ),
          ],
          ["Fault", v?.fault],
          ["Result", v?.result && <ResultWord v={v} t={t} />],
          ["Work certified", v && t(v.certified ? "Yes" : "No")],
          ["Estimate", see && v?.estimatePaise ? cash(v.estimatePaise) : null],
          [
            "More than the estimate by",
            see && v?.overEstimatePaise ? cash(v.overEstimatePaise) : null,
          ],
          ["Paid on this machine this year", see ? cash(l.yearPaise) : null],
          ["From", l.periodFrom && shortDay(l.periodFrom)],
          ["To", l.periodTo && shortDay(l.periodTo)],
          [
            "Visits in the period",
            l.amcVisits &&
              (l.amcVisits
                .map((x) => x.number + " " + shortDay(x.date))
                .join(", ") ||
                t("No certified visit in this period")),
          ],
          ["Who pays", l.recover ? t("Recovered from the hire bill") : null],
          ["Why the visit is billed again", l.partReason],
          ["Why it is charged under warranty or AMC", l.reason],
          [
            "Project Manager's reason",
            l.pmReason && l.pmReason + " · " + l.pmReasonBy,
          ],
        ]}
      />
      {b.canReason && holds.some((h) => h.key === "PM_REASON") && (
        <PmReason {...{ b, t, refresh }} line={l} />
      )}
      {v?.files.length > 0 && (
        <Pictures
          t={t}
          files={["BEFORE", "AFTER", "REPORT"].flatMap((kind) =>
            v.files.filter((f) => f.kind === kind).slice(-1),
          )}
        />
      )}
    </section>
  );
}
function PayOutside({ b, t, refresh }) {
  const [form, set] = useState({
      paidOn: "",
      mode: "BANK",
      reference: "",
      amount: rupees(b.totalPaise),
    }),
    [busy, wait] = useState(false),
    [error, fail] = useState(null);
  const input = (key, more = {}) => ({
    name: key,
    required: true,
    value: form[key],
    onChange: (e) => set({ ...form, [key]: e.target.value }),
    ...more,
  });
  async function save(e) {
    e.preventDefault();
    wait(true);
    fail(null);
    try {
      const { amount, ...body } = form;
      await api(root + "/" + b.id + "/paid-outside", {
        method: "POST",
        body: {
          projectId: b.projectId,
          ...body,
          amountPaise: toPaise(amount),
        },
      });
      refresh();
    } catch (x) {
      fail(x);
      wait(false);
    }
  }
  return (
    <details className="panel padBox">
      <summary>{t("Mark as paid outside the ERP")}</summary>
      <form className="fields" onSubmit={save}>
        <p className="full">
          {t("This records a payment already made. No money moves.")}
        </p>
        <label className="short">
          {t("Paid on")}
          <input {...input("paidOn", { type: "date" })} />
          <FieldError error={error} name="paidOn" t={t} />
        </label>
        <label className="short">
          {t("How it was paid")}
          <select {...input("mode")}>{options(paidModes, t)}</select>
        </label>
        <label>
          {t("Payment reference")}
          <input {...input("reference", { maxLength: 100 })} />
          <FieldError error={error} name="reference" t={t} />
        </label>
        <label className="short">
          {t("Amount (₹)")}
          <input
            {...input("amount", {
              type: "number",
              min: "0.01",
              step: "0.01",
              inputMode: "decimal",
            })}
          />
          <FieldError error={error} name="amountPaise" t={t} />
        </label>
        {error && (
          <p role="alert" className="full">
            {t(error.message)}
          </p>
        )}
        <button className="primary full" disabled={busy}>
          {t("Save")}
        </button>
      </form>
    </details>
  );
}
function Record({ b, t, actor, go, refresh, editing }) {
  const see = b.canSeeCosts,
    amount = (n) => (see && n ? cash(n) : null);
  const lines = b.lines.map((line) => (
    <Line key={line.position} {...{ b, line, t, go, refresh }} />
  ));
  return (
    <div className="billRecord">
      <div className="stack">
        {editing && lines}
        {!editing && see && (
          <section className="panel padBox billFile">
            <h2>{t(b.kind === "CASH" ? "Voucher photo" : "Invoice file")}</h2>
            <Pictures files={b.files} t={t} label={t("Invoice file")} />
          </section>
        )}
        {!editing && (
          <section className="panel padBox">
            <h2>{t("Figures")}</h2>
            <Facts
              t={t}
              rows={[
                ["Total", amount(b.totalPaise)],
                ["Budget", t(b.budgetWord)],
                [b.kind === "CASH" ? "Who paid" : "Firm", b.firm],
                ["What for", b.purpose],
                ["Invoice number", b.invoiceNo],
                [
                  b.kind === "CASH" ? "Date paid" : "Invoice date",
                  shortDay(b.invoiceDate),
                ],
                ["Received on", b.receivedOn && shortDay(b.receivedOn)],
                ["Due date", b.dueOn && shortDay(b.dueOn)],
                ["GSTIN", b.firmGstin],
                ["MSME firm", b.msme && t(msme[b.msme])],
                [
                  "Taxable value",
                  b.kind === "CASH" ? null : amount(b.taxablePaise),
                ],
                ["CGST", amount(b.cgstPaise)],
                ["SGST", amount(b.sgstPaise)],
                ["IGST", amount(b.igstPaise)],
                ["Rounding", amount(b.roundingPaise)],
                ["Kind of bill", t(billKinds[b.kind])],
                ["Entered by", b.maker + " · " + shown(b.madeAt)],
              ]}
            />
          </section>
        )}
        {b.paid && (
          <section className="panel padBox">
            <h2>{t("Paid outside the ERP")}</h2>
            <Facts
              t={t}
              rows={[
                ["Paid on", shortDay(b.paid.on)],
                ["How it was paid", t(paidModes[b.paid.mode])],
                ["Payment reference", b.paid.reference],
                ["Amount (₹)", amount(b.paid.amountPaise)],
                ["Entered by", b.paid.by],
              ]}
            />
          </section>
        )}
      </div>
      <div className="stack">
        {!editing && lines}
        {b.readiness.length > 0 && <Payment b={b} t={t} />}
        {b.canPay && <PayOutside {...{ b, t, refresh }} />}
        {see && !["HELD", "DRAFT"].includes(b.state) && (
          <section className="stack">
            <h2>{t("Approval")}</h2>
            <ApprovalProtocol
              docType={billType}
              docId={b.id}
              language={actor.language}
              onChange={refresh}
            />
          </section>
        )}
      </div>
    </div>
  );
}
export default function ServiceBill({ actor, route, scope, go, t }) {
  const [attempt, again] = useState(0),
    f = route.listParams,
    creating = !route.id;
  const refresh = () => again((n) => n + 1);
  const { data: b, error } = useServerData(
    !creating && actor.userId,
    root + "/" + route.id,
    scope,
    undefined,
    String(attempt),
    true,
  );
  const list = useServerData(creating && actor.userId, root, scope, {
    size: "1",
    form: "1",
  });
  const choices = list.data?.choices ?? [],
    projects = [...new Set(choices.map((m) => m.projectId))];
  const [chosen, chooseProject] = useState("");
  // From a visit, a job card or a machine: the line is filled in.
  const from = choices.find((m) => m.id === f.category),
    [kind, id] = (f.by ?? "").split(/:(.*)/s),
    visit = from?.visits.find((v) =>
      kind === "visit" ? v.id === id : kind === "job" && v.jobId === id,
    );
  const start = {
    firmName: visit?.firm,
    firmGstin: visit?.firmGstin,
    line: { machineId: from?.id ?? "", visitId: visit?.id ?? "" },
  };
  const project = b?.projectId ?? from?.projectId ?? (chosen || projects[0]),
    fail = error || (creating && list.error);
  return (
    <section className="plantRegister plantOps visits stack">
      <PageHeader
        t={t}
        title={
          b
            ? b.number + " · " + b.firm
            : t(creating ? "New service bill" : "Service bill")
        }
        parent={t("Service bills")}
        back={() => go(billPath, "All", "", scope)}
        project={
          creating && !from && projects.length > 1 ? (
            <select
              className="singleProject"
              aria-label={t("Project")}
              value={project}
              onChange={(e) => chooseProject(e.target.value)}
            >
              {projects.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          ) : null
        }
      />
      {fail ? (
        <>
          <ApiState error={fail} t={t} />
          <button onClick={refresh}>{t("Try again")}</button>
        </>
      ) : (creating ? !list.data : !b) ? (
        <div role="status" className="setupLoading" aria-label={t("Loading")}>
          <div className="panel" />
        </div>
      ) : (
        <>
          {b && (
            <p className="visitWaiting billState">
              <span className={"status " + billTone(b.state)}>
                {t(b.stateWord)}
              </span>{" "}
              {b.holds.length > 0 &&
                [...new Set(b.holds.map((h) => t(h.word)))].join(", ")}
              {b.waiting && (
                <>
                  {b.holds.length > 0 && " · "}
                  {t("Waiting for")}: <b>{t(b.waiting.label)}</b>
                  {b.waiting.names.length > 0 &&
                    " · " + b.waiting.names.join(", ")}
                </>
              )}
            </p>
          )}
          {(creating || b.canEdit) && (
            <Entry
              key={creating ? project : b.id + b.version}
              {...{ actor, t, project, start }}
              bill={b}
              choices={
                b?.choices ?? choices.filter((m) => m.projectId === project)
              }
              saved={(id) =>
                id !== route.id
                  ? go(billPath, "All", id, project, {}, true)
                  : refresh()
              }
            />
          )}
          {b && (
            <Record {...{ b, t, actor, go, refresh }} editing={b.canEdit} />
          )}
        </>
      )}
    </section>
  );
}
