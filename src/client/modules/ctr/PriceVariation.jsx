import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { useSend } from "../proc/parts";
import { money, pct } from "./OrderList";
const blank = () => ({ baseDate: "", thresholdPaise: 0, components: [] });
export function Clause({ value: v, t, update }) {
  if (!v)
    return (
      <button onClick={() => update(blank())}>{t("Price variation")}</button>
    );
  function form(p, client) {
    const edit = (patch) =>
      update(
        client ? { ...v, client: { ...p, ...patch } } : { ...v, ...patch },
      );
    return (
      <div className="woStack">
        <h3>{t(client ? "Client escalation" : "Price variation")}</h3>
        <div className="woGrid">
          <label>
            {t("Base date")}
            <input
              type="date"
              value={p.baseDate}
              onChange={(e) => edit({ baseDate: e.target.value })}
            />
          </label>
          <label>
            {t("Threshold")} ₹
            <input
              type="number"
              min={0}
              step={0.01}
              value={p.thresholdPaise / 100}
              onChange={(e) =>
                edit({ thresholdPaise: Math.round(+e.target.value * 100) })
              }
            />
          </label>
        </div>
        {p.components.map((c, i) => {
          const patch = (b) =>
            edit({
              components: p.components.map((x, j) =>
                j === i ? { ...x, ...b } : x,
              ),
            });
          return (
            <div className="woGrid" key={i}>
              <label>
                {t("Component")}
                <select
                  value={c.name}
                  onChange={(e) => patch({ name: e.target.value })}
                >
                  {["Labour", "Steel", "Cement", "Fuel", "Others"].map((k) => (
                    <option key={k} value={k}>
                      {t(k)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Share")} %
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.01}
                  value={c.shareBp / 100}
                  onChange={(e) =>
                    patch({ shareBp: Math.round(+e.target.value * 100) })
                  }
                />
              </label>
              <label>
                {t("Index")}
                <input
                  value={c.index}
                  onChange={(e) => patch({ index: e.target.value })}
                />
              </label>
              <label>
                {t("Base month")}
                <input
                  type="month"
                  value={c.baseMonth || p.baseDate.slice(0, 7)}
                  onChange={(e) => patch({ baseMonth: e.target.value })}
                />
              </label>
              {!client && (
                <label className="woTick">
                  <input
                    type="checkbox"
                    checked={!!(c.freeIssue ?? c.excluded)}
                    onChange={(e) => patch({ freeIssue: e.target.checked })}
                  />
                  {t("Free issue")}
                </label>
              )}
              <button
                onClick={() =>
                  edit({ components: p.components.filter((_, j) => j !== i) })
                }
              >
                {t("Remove")}
              </button>
            </div>
          );
        })}
        <button
          onClick={() =>
            edit({
              components: [
                ...p.components,
                { name: "Labour", index: "", shareBp: 0 },
              ],
            })
          }
        >
          {t("Add component")}
        </button>
      </div>
    );
  }
  return (
    <section className="panel padBox woStack">
      {form(v, false)}
      {v.client ? (
        form(v.client, true)
      ) : (
        <button onClick={() => update({ ...v, client: blank() })}>
          {t("Client escalation")}
        </button>
      )}
    </section>
  );
}
export function PriceVariation({ d, t }) {
  const [billId, choose] = useState(""),
    [tick, refresh] = useState(0),
    [index, set] = useState({ name: "", source: "", month: "", value: "" });
  const { data, error } = useServerData(
    true,
    "ctr/price-variation/back-to-back",
    "",
    { workOrderId: d.id },
    String(tick),
  );
  const calc = useServerData(
    !!billId,
    "ctr/price-variation/back-to-back",
    "",
    { workOrderId: d.id, billId },
    String(tick),
  );
  const call = useSend("ctr/work-orders/" + d.id, t);
  const done = () => refresh((n) => n + 1);
  if (!data) return <p>{t(error?.message || "Loading")}</p>;
  return (
    <section className="panel padBox woStack">
      <h3>{t("Price variation")}</h3>
      {data.clause.components.map((c) => (
        <p key={c.name}>
          {t(c.name)} · {pct(c.shareBp / 100)} · {c.index} · {c.baseMonth}{" "}
          {c.excluded && t("Free issue")}
        </p>
      ))}
      {data.indices.map((i) => (
        <div key={i.id} className="woLine">
          <span>
            {i.name} · {i.month} · {i.valueMilli / 1000} · {i.source}
          </span>
          {i.checkedAt
            ? t("Checked")
            : data.canCheck && (
                <button
                  disabled={call.busy}
                  onClick={() =>
                    call.send("/indices/" + i.id + "/check", "POST", {}, done)
                  }
                >
                  {t("Check")}
                </button>
              )}
        </div>
      ))}
      {data.canEnter && (
        <div className="woGrid">
          {[
            ["name", "Index", "text"],
            ["month", "Month", "month"],
            ["value", "Value", "number"],
            ["source", "Source document", "text"],
          ].map(([key, label, type]) => (
            <label key={key}>
              {t(label)}
              <input
                type={type}
                value={index[key]}
                onChange={(e) => set({ ...index, [key]: e.target.value })}
              />
            </label>
          ))}
          <button
            disabled={call.busy}
            onClick={() =>
              call.send(
                "/indices",
                "POST",
                { ...index, valueMilli: Math.round(+index.value * 1000) },
                done,
              )
            }
          >
            {t("Save index")}
          </button>
        </div>
      )}
      <label>
        {t("Bill")}
        <select value={billId} onChange={(e) => choose(e.target.value)}>
          <option value="">{t("Choose")}</option>
          {d.bills.map((b) => (
            <option key={b.id} value={b.id}>
              {b.reference}
            </option>
          ))}
        </select>
      </label>
      {calc.error && <p role="alert">{t(calc.error.message)}</p>}
      {calc.data?.rows.map((r) => (
        <div className="woStack" key={r.itemId}>
          <strong>
            {r.boq} · {r.description}
          </strong>
          {[
            ["Client escalation", r.expected],
            ["Price variation", r.sub],
          ].map(([key, v]) => (
            <div key={key}>
              <strong>
                {t(key)} · {money(v.total)}
              </strong>
              {v.components.map((c) => (
                <p key={c.name}>
                  {t(c.name)} ·{" "}
                  {c.excluded
                    ? t("Free issue")
                    : money(c.value) +
                      " × " +
                      pct(c.shareBp / 100) +
                      " × (" +
                      c.current / 1000 +
                      " − " +
                      c.base / 1000 +
                      ") / " +
                      c.base / 1000 +
                      " = " +
                      money(c.amountPaise)}
                </p>
              ))}
            </div>
          ))}
          <p>
            {t(r.source)} {money(r.clientPaise)} · {t("Payable")}{" "}
            {money(r.paidPaise)} · {t("Margin")} {money(r.marginPaise)}
          </p>
          {r.heldPaise > 0 && (
            <p>
              {t("Held: client escalation not received yet")} ·{" "}
              {money(r.heldPaise)}
            </p>
          )}
        </div>
      ))}
      {data.canEnter && calc.data && (
        <button
          disabled={call.busy}
          onClick={() =>
            call.send(
              "/price-variation",
              "POST",
              { billId, month: calc.data.month },
              done,
            )
          }
        >
          {t("Add to bill")}
        </button>
      )}
      {call.error}
    </section>
  );
}
