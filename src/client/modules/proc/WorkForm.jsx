import { useState } from "react";
import { fuelBy, hireBases, lumpSum } from "../../../shared/procurement";
import { machineTypes } from "../../../shared/machineTypes";
import { cash } from "../../../shared/rupees";
import { api } from "../../platform/api/client";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { gateTone, milli, paise, plain } from "./parts";
const blank = {
  key: "new",
  item: "",
  basis: "",
  quantity: "",
  rate: "",
  mobilisation: "",
  demobilisation: "",
};
const saved = (l) => ({
  ...l.work,
  key: l.id,
  id: l.id,
  title: l.resource + " · " + l.wbsCode,
  wbsCode: l.wbsCode,
  resource: l.resource,
  operator: l.work.operator ? "VENDOR" : "US",
  quantity: plain(l.quantityMilli, 1000),
  rate: plain(l.ratePaise, 100),
  mobilisation: plain(l.work.mobilisationPaise, 100),
  demobilisation: plain(l.work.demobilisationPaise, 100),
  body: plain(l.work.bodyMilli, 1000),
  unit: l.unit,
  gstCode: l.gstCode ?? "",
});
// A new hire or service order, or the change of a draft (`order`) or of an
// order in force (`amend`).
export function WorkForm({
  type,
  data,
  order = undefined,
  amend = undefined,
  choose = undefined,
  busy,
  refused,
  close,
  save,
  t,
}) {
  const phone = usePhone(),
    [lines, setLines] = useState(() => order?.lines.map(saved) ?? [blank]);
  const set = (key, next) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...next } : l)));
  const bodyOf = (l) => {
    const item = data.items?.find((i) => i.key === l.item),
      at = {
        wbsCode: l.wbsCode ?? item?.wbsCode,
        resource: l.resource ?? item?.item,
        ratePaise: paise(l.rate),
        basis: l.basis || undefined,
        detail: l.detail,
        gstCode: l.gstCode || undefined,
      };
    return type === "SERVICE"
      ? { ...at, unit: l.unit, quantityMilli: milli(l.quantity || 0) }
      : {
          ...at,
          quantityMilli: milli(l.quantity || 0),
          machineType: l.machineType || undefined,
          startDate: l.startDate,
          operator: l.operator && l.operator === "VENDOR",
          fuelBy: l.fuelBy,
          idleRule: l.idleRule,
          mobilisationPaise: paise(l.mobilisation),
          demobilisationPaise: paise(l.demobilisation),
          ...(l.basis === "M3" && {
            bodyMilli: milli(l.body || 0),
            vehicle: l.vehicle,
            measuredBy: l.measuredBy,
            measuredOn: l.measuredOn,
          }),
        };
  };
  function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    save({
      type,
      ...(order ? {} : { vendorId: f.vendorId }),
      reason: f.reason,
      paymentTermId: f.paymentTermId || undefined,
      constraintId: f.constraintId || undefined,
      terms: f.terms,
      lines: lines.map((l) => ({ ...(l.id && { id: l.id }), ...bodyOf(l) })),
    });
  }
  const buttons = [
      <button key="close" type="button" onClick={close}>
        {t("Cancel")}
      </button>,
      <button key="save" form="order" className="primary" disabled={busy}>
        {t("Save")}
      </button>,
    ],
    constraints = [
      ...(order?.constraint ? [order.constraint] : []),
      ...data.constraints.filter((c) => c.id !== order?.constraint?.id),
    ];
  return (
    <form id="order" className="procForm" onSubmit={submit}>
      <div className="panel padBox fields finForm">
        {!order && data.projects.length > 1 && (
          <label>
            {t("Project")}
            <select
              value={data.project}
              onChange={(e) => choose(e.target.value)}
            >
              {data.projects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {!order && (
          <label>
            {t("Vendor")}
            <select name="vendorId" required defaultValue="">
              <option value="">{t("Choose")}</option>
              {data.vendors.map((v) => (
                <option
                  key={v.id}
                  value={v.id}
                  disabled={v.state !== "APPROVED"}
                >
                  {v.name}
                  {v.hold && " · " + t("On hold")}
                </option>
              ))}
            </select>
          </label>
        )}
        {!amend && (
          <label className="wide">
            {t("Why there is no statement")}
            <input
              name="reason"
              required
              minLength={10}
              maxLength={500}
              defaultValue={order?.reason ?? ""}
            />
          </label>
        )}
        {!amend && type === "HIRE" && constraints.length > 0 && (
          <label className="wide">
            {t("Plant constraint it answers")}
            <select
              name="constraintId"
              defaultValue={order?.constraint?.id ?? ""}
            >
              <option value="">{t("None")}</option>
              {constraints.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="wide">
          {t("Payment term")}
          <select
            name="paymentTermId"
            defaultValue={order?.paymentTerm?.id ?? ""}
          >
            <option value="">{t("Not set")}</option>
            {data.paymentTerms.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {lines.map((l) => (
        <Line
          key={l.key}
          {...{ type, l, data, t }}
          project={order?.project ?? data.project}
          set={(next) => set(l.key, next)}
          body={() => bodyOf(l)}
        />
      ))}
      <div className="panel padBox fields finForm">
        {(order ? order.termsState : data.library) ? (
          <p className="wide termsNote">
            {t("The clauses come from the library. See the Terms tab of the order.")}
          </p>
        ) : (
        <label className="wide">
          {t("Terms and conditions")}
          <textarea
            name="terms"
            rows={4}
            maxLength={20000}
            defaultValue={(order ? order.terms : data.terms) ?? ""}
          />
          <small>
            {t(
              "First a heading, then one clause on each line. Leave a line empty before the next heading.",
            )}
          </small>
        </label>
        )}
        {refused && <div className="wide">{refused}</div>}
        {!phone && <div className="wide finButtons">{buttons}</div>}
      </div>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
    </form>
  );
}
function Line({ type, l, data, project, set, body, t }) {
  const item = data.items?.find((i) => i.key === l.item),
    hire = type === "HIRE",
    m3 = l.basis === "M3",
    lump = l.basis === "LUMP",
    unit = hire ? hireBases[l.basis]?.unit : lump ? lumpSum : l.basis && l.unit;
  const attr = (key) => ({
      value: l[key] ?? "",
      onChange: (e) => set({ [key]: e.target.value }),
    }),
    number = (key, label, step, required = true) => (
      <label>
        {label}
        <input
          type="number"
          inputMode="decimal"
          min={required ? step : "0"}
          step={step}
          required={required}
          {...attr(key)}
        />
      </label>
    ),
    pick = (key, label, options) => (
      <label>
        {t(label)}
        <select required {...attr(key)}>
          <option value="">{t("Choose")}</option>
          {options.map(([value, word]) => (
            <option key={value} value={value}>
              {t(word)}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <fieldset className="panel padBox fields finForm">
      {l.id ? (
        <b className="wide">{l.title}</b>
      ) : (
        <label className="wide">
          {t("Line of the budget")}
          <select
            required
            value={l.item}
            onChange={(e) => {
              const next = data.items.find((i) => i.key === e.target.value);
              set({
                item: e.target.value,
                machineType: next?.machineType ?? "",
                gstCode: next?.gstCode ?? "",
              });
            }}
          >
            <option value="">{t("Choose")}</option>
            {data.items.map((i) => (
              <option key={i.key} value={i.key}>
                {i.item} · {i.wbsCode}
              </option>
            ))}
          </select>
          {item && item.unit !== "lot" && (
            <small>
              {t("Budget rate")} {cash(item.budgetRatePaise)} / {item.unit}
            </small>
          )}
        </label>
      )}
      <label className="wide">
        {t(hire ? "Machine" : "Description of the service")}
        <input
          required
          minLength={3}
          maxLength={hire ? 200 : 500}
          {...attr("detail")}
        />
      </label>
      {hire &&
        !item?.machineType &&
        pick("machineType", "Kind of machine", Object.entries(machineTypes))}
      {pick(
        "basis",
        hire ? "Hire basis" : "Paid as",
        hire
          ? Object.entries(hireBases)
              // Only a tipper or a dumper is hired by the volume it carries.
              .filter(([key]) => key !== "M3" || l.machineType === "TIP")
              .map(([key, b]) => [key, b.label])
          : [
              ["LUMP", "Lump sum"],
              ["RATE", "Rate for a quantity"],
            ],
      )}
      {!hire && l.basis === "RATE" && (
        <label>
          {t("Unit")}
          <input required maxLength={20} {...attr("unit")} />
        </label>
      )}
      {!lump &&
        number(
          "quantity",
          t(hire ? "Minimum period" : "Quantity") +
            (unit ? " (" + t(unit) + ")" : ""),
          "0.001",
        )}
      {number("rate", t(lump ? "Lump sum" : "Rate"), "0.01")}
      {hire && (
        <>
          <label>
            {t("Start date")}
            <input type="date" required {...attr("startDate")} />
          </label>
          {pick("operator", "Operator", [
            ["VENDOR", "By the vendor"],
            ["US", "By us"],
          ])}
          {pick("fuelBy", "Fuel", Object.entries(fuelBy))}
          {number("mobilisation", t("Mobilisation charge"), "0.01", false)}
          {number("demobilisation", t("Demobilisation charge"), "0.01", false)}
        </>
      )}
      <label>
        {t("GST")}
        <select {...attr("gstCode")}>
          <option value="">{t("Choose")}</option>
          {data.gstCodes.map((g) => (
            <option key={g.code} value={g.code}>
              {g.rate} %
            </option>
          ))}
        </select>
      </label>
      {hire && (
        <label className="wide">
          {t("Idle-time rule")}
          <input maxLength={500} {...attr("idleRule")} />
        </label>
      )}
      {hire && m3 && (
        <>
          <p className="wide">
            {t(
              "The volume is the measured body of the vehicle, not a measured quantity of work.",
            )}
          </p>
          <label>
            {t("Vehicle number")}
            <input required minLength={4} maxLength={20} {...attr("vehicle")} />
          </label>
          {number("body", t("Body volume (m³)"), "0.001")}
          <label>
            {t("Measured by")}
            <input
              required
              minLength={3}
              maxLength={100}
              {...attr("measuredBy")}
            />
          </label>
          <label>
            {t("Measured on")}
            <input type="date" required {...attr("measuredOn")} />
          </label>
          <small className="wide">
            {t("Add the signed photo of the measurement after you save.")}
          </small>
        </>
      )}
      <Check
        {...{ type, project, t }}
        body={body()}
        ready={!!(l.basis && l.rate && (l.id || l.item))}
      />
    </fieldset>
  );
}
// Asks the server what the budget says about this line before it is saved.
function Check({ type, project, body, ready, t }) {
  const [answer, tell] = useState(null),
    [busy, lock] = useState(false),
    key = JSON.stringify(body);
  async function ask() {
    lock(true);
    try {
      tell({
        key,
        data: await api("proc/orders/check", {
          method: "POST",
          body: { projectId: project, type, line: body, dryRun: true },
        }),
      });
    } catch (e) {
      tell({ key, error: e.message });
    } finally {
      lock(false);
    }
  }
  const now = answer?.key === key ? answer : null;
  return (
    <div className="wide procLine">
      <div>
        <button type="button" disabled={busy || !ready} onClick={ask}>
          {t("Check the budget")}
        </button>
      </div>
      {now?.error && <p role="alert">{t(now.error)}</p>}
      {now?.data && (
        <div
          className="procGate"
          data-tone={gateTone(now.data.result)}
          role="status"
        >
          <b>{t(now.data.words)}</b>
          <span>
            {t("Order")} {cash(now.data.amountPaise)}
          </span>
        </div>
      )}
    </div>
  );
}
