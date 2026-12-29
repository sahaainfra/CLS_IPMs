import { useState } from "react";
import { priceBases } from "../../../shared/procurement";
import { cash } from "../../../shared/rupees";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { milli, paise, plain } from "./parts";
import { quantity } from "./words";
const blank = () => ({
  key: crypto.randomUUID(),
  item: "",
  quantity: "",
  rate: "",
  freight: "",
  gstCode: "",
  schedule: [{ dueOn: "", quantity: "" }],
});
const saved = (l) => ({
  key: l.id,
  id: l.id,
  title: l.item + " · " + l.wbsCode,
  unit: l.unit,
  quantity: plain(l.quantityMilli, 1000),
  rate: plain(l.ratePaise, 100),
  freight: plain(l.freightPaise, 100),
  gstCode: l.gstCode ?? "",
  schedule: l.schedule.map((s) => ({
    dueOn: s.dueOn,
    quantity: plain(s.quantityMilli, 1000),
  })),
});
// Material that is here already fills in its own order.
const arrived = (l, data) => {
  const item = data.items.find(
    (i) => i.itemCode === l.itemCode && i.wbsCode === l.wbsCode,
  );
  return {
    ...blank(),
    item: item?.key ?? "",
    gstCode: item?.gstCode ?? "",
    quantity: plain(l.quantityMilli, 1000),
    rate: plain(l.ratePaise, 100),
    schedule: [{ dueOn: data.today, quantity: plain(l.quantityMilli, 1000) }],
  };
};
// A new order without a statement, or the change of a draft (`order`). `amend`
// holds the lines in force of an order that is amended: they stay in the form.
export function OrderForm({
  data,
  order = undefined,
  amend = undefined,
  receipt = undefined,
  choose = undefined,
  busy,
  refused,
  close,
  save,
  t,
}) {
  const phone = usePhone(),
    [vendor, pick] = useState(receipt?.vendorId ?? ""),
    [term, setTerm] = useState(
      order?.paymentTerm?.id ??
        data.vendors?.find((v) => v.id === receipt?.vendorId)?.termId ??
        "",
    ),
    [basis, setBasis] = useState(order?.priceBasis ?? "DELIVERED"),
    [lines, setLines] = useState(
      () =>
        order?.lines.map(saved) ??
        (receipt ? receipt.lines.map((l) => arrived(l, data)) : [blank()]),
    );
  const set = (key, next) =>
      setLines((all) =>
        all.map((l) => (l.key === key ? { ...l, ...next } : l)),
      ),
    itemOf = (l) => data.items?.find((i) => i.key === l.item);
  function choosing(l, key) {
    const item = data.items.find((i) => i.key === key);
    set(l.key, {
      item: key,
      gstCode: item?.gstCode ?? "",
      // The rest of an approved indent fills in what it knows.
      ...(item?.indent && {
        quantity: plain(item.indent.quantityMilli, 1000),
        schedule: [
          {
            dueOn: item.indent.needBy,
            quantity: plain(item.indent.quantityMilli, 1000),
          },
        ],
      }),
    });
  }
  const total = lines.reduce(
    (n, l) =>
      n +
      Math.round(
        (milli(l.quantity || 0) *
          (paise(l.rate) + (basis === "EX_WORKS" ? paise(l.freight) : 0))) /
          1000,
      ),
    0,
  );
  function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    save({
      ...(order ? {} : { vendorId: vendor }),
      ...(receipt && { forReceipts: receipt.lines.map((l) => l.id) }),
      reason: f.reason,
      paymentTermId: term,
      priceBasis: basis,
      deliveryTerm: f.deliveryTerm,
      terms: f.terms,
      lines: lines.map((l) => {
        const item = itemOf(l);
        return {
          ...(l.id
            ? { id: l.id }
            : item.indent
              ? { indentLineId: item.indent.lineId }
              : { wbsCode: item.wbsCode, itemCode: item.itemCode }),
          quantityMilli: milli(l.quantity),
          ratePaise: paise(l.rate),
          freightPaise: basis === "EX_WORKS" ? paise(l.freight) : 0,
          gstCode: l.gstCode || undefined,
          schedule: l.schedule.map((s) => ({
            dueOn: s.dueOn,
            quantityMilli: milli(s.quantity || l.quantity),
          })),
        };
      }),
    });
  }
  const buttons = [
    <button key="close" type="button" onClick={close}>
      {t("Cancel")}
    </button>,
    <button key="save" form="order" className="primary" disabled={busy}>
      {t("Save")}
    </button>,
  ];
  const figure = (l, key, label, step) => (
    <label>
      {t(label)}
      <input
        type="number"
        inputMode="decimal"
        required
        min="0"
        step={step}
        value={l[key]}
        onChange={(e) => set(l.key, { [key]: e.target.value })}
      />
    </label>
  );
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
            <select
              required
              value={vendor}
              onChange={(e) => {
                pick(e.target.value);
                setTerm(
                  data.vendors.find((v) => v.id === e.target.value)?.termId ??
                    "",
                );
              }}
            >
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
        {!amend && !order?.comparison && (
          <label className="wide">
            {t("Why there is no statement")}
            <input
              name="reason"
              required
              minLength={10}
              maxLength={500}
              defaultValue={order?.reason ?? receipt?.why ?? ""}
            />
          </label>
        )}
        <label className="procTerm">
          {t("Payment term")}
          <select
            required
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          >
            <option value="">{t("Choose")}</option>
            {data.paymentTerms.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Price basis")}
          <select value={basis} onChange={(e) => setBasis(e.target.value)}>
            {Object.entries(priceBases).map(([key, label]) => (
              <option key={key} value={key}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label className="wide">
          {t("Delivery term")}
          <input
            name="deliveryTerm"
            maxLength={200}
            defaultValue={order?.deliveryTerm ?? ""}
          />
        </label>
      </div>
      {lines.map((l) => {
        const item = itemOf(l),
          unit = l.unit ?? item?.unit;
        return (
          <fieldset key={l.key} className="panel padBox fields finForm">
            {l.id ? (
              <b className="wide">{l.title}</b>
            ) : (
              <label className="wide">
                {t("Item in the budget")}
                <select
                  required
                  value={l.item}
                  onChange={(e) => choosing(l, e.target.value)}
                >
                  <option value="">{t("Choose")}</option>
                  {data.items.map((i) => (
                    <option key={i.key} value={i.key}>
                      {i.item} · {i.wbsCode}
                      {i.indent && " · " + i.indent.reference}
                    </option>
                  ))}
                </select>
                {item && (
                  <small>
                    {t("Budget rate")} {cash(item.budgetRatePaise)} / {unit}
                  </small>
                )}
              </label>
            )}
            <label>
              {t("Quantity")} {unit && "(" + unit + ")"}
              <input
                type="number"
                inputMode="decimal"
                required
                min="0.001"
                step="0.001"
                value={l.quantity}
                onChange={(e) =>
                  set(l.key, {
                    quantity: e.target.value,
                    // One delivery always brings the whole quantity.
                    ...(l.schedule.length === 1 && {
                      schedule: [
                        { ...l.schedule[0], quantity: e.target.value },
                      ],
                    }),
                  })
                }
              />
            </label>
            {figure(l, "rate", "Rate", "0.01")}
            {basis === "EX_WORKS" && figure(l, "freight", "Freight", "0.01")}
            <label>
              {t("GST")}
              <select
                value={l.gstCode}
                onChange={(e) => set(l.key, { gstCode: e.target.value })}
              >
                <option value="">{t("From the item")}</option>
                {data.gstCodes.map((g) => (
                  <option key={g.code} value={g.code}>
                    {g.rate} %
                  </option>
                ))}
              </select>
            </label>
            <Deliveries {...{ l, unit, t }} set={(next) => set(l.key, next)} />
            {(amend ? !amend.has(l.id) : !l.id && lines.length > 1) && (
              <div className="wide">
                <button
                  type="button"
                  onClick={() =>
                    setLines((all) => all.filter((x) => x.key !== l.key))
                  }
                >
                  {t("Remove the line")}
                </button>
              </div>
            )}
          </fieldset>
        );
      })}
      <div className="panel padBox fields finForm">
        <div className="wide procChosen">
          <span>
            {t("Taxable value")} <b>{cash(total)}</b>
          </span>
          {(!order || amend) && (
            <button
              type="button"
              onClick={() => setLines((all) => [...all, blank()])}
            >
              {t("Add a line")}
            </button>
          )}
        </div>
        {(order ? order.termsState : data.library) ? (
          <p className="wide termsNote">
            {t("The clauses come from the library. See the Terms tab of the order.")}
          </p>
        ) : (
        <label className="wide">
          {t("Terms and conditions")}
          <textarea
            name="terms"
            rows={5}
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
function Deliveries({ l, unit, set, t }) {
  const change = (i, next) =>
      set({
        schedule: l.schedule.map((s, n) => (n === i ? { ...s, ...next } : s)),
      }),
    left =
      milli(l.quantity || 0) -
      l.schedule.reduce((n, s) => n + milli(s.quantity || 0), 0);
  return (
    <div className="wide procDeliveries">
      <b>{t("Delivery schedule")}</b>
      {l.schedule.map((s, i) => (
        <div key={i}>
          <input
            type="date"
            required
            aria-label={t("Delivery date") + " " + (i + 1)}
            value={s.dueOn}
            onChange={(e) => change(i, { dueOn: e.target.value })}
          />
          <input
            type="number"
            inputMode="decimal"
            required
            min="0.001"
            step="0.001"
            aria-label={t("Delivery quantity") + " " + (i + 1)}
            value={s.quantity}
            onChange={(e) => change(i, { quantity: e.target.value })}
          />
          {l.schedule.length > 1 && (
            <button
              type="button"
              aria-label={t("Remove") + " " + (i + 1)}
              onClick={() =>
                set({ schedule: l.schedule.filter((_, n) => n !== i) })
              }
            >
              ×
            </button>
          )}
        </div>
      ))}
      <div>
        <button
          type="button"
          onClick={() =>
            set({
              schedule: [
                ...l.schedule,
                { dueOn: "", quantity: left > 0 ? String(left / 1000) : "" },
              ],
            })
          }
        >
          {t("Add a delivery")}
        </button>
        {left !== 0 && (
          <small role="status">
            {t(left > 0 ? "Still to schedule" : "Too much")}:{" "}
            {quantity(Math.abs(left), unit ?? "")}
          </small>
        )}
      </div>
    </div>
  );
}
