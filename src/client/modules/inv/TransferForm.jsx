import { useState } from "react";
import { transfersPath } from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { todayIST } from "../../../shared/today";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { gateTone, milli, Shell, useSend } from "../proc/parts";
import { quantity } from "./words";
const blank = (more) => ({
  key: crypto.randomUUID(),
  itemId: "",
  toItemId: "",
  wbsCode: "",
  quantity: "",
  ...more,
});
// "new~<to store>~<from store>~<item>~<quantity>~<work>" comes from Find stock.
export function NewTransfer({ route, go, scope, t }) {
  const [, toStore = "", fromStore = "", item = "", amount = "", work = ""] =
      route.q.split("~"),
    [toStoreId, sendTo] = useState(toStore),
    [fromStoreId, takeFrom] = useState(fromStore),
    [lines, change] = useState(() => [
      blank({ itemId: item, quantity: amount, wbsCode: work }),
    ]),
    phone = usePhone(),
    { busy, send, error: refused } = useSend("inv/transfers", t),
    title = t("New transfer"),
    back = () => go(transfersPath, "All", "", scope);
  const { data, error } = useServerData(
    true,
    "inv/transfers/start",
    "",
    { fromStoreId, toStoreId },
    "",
    true,
  );
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const to = data.stores.find((x) => x.id === toStoreId),
    from = data.stores.find((x) => x.id === fromStoreId),
    between = !!from && !!to && from.project !== to.project,
    many = new Set(data.stores.map((x) => x.project)).size > 1,
    keeps = data.projects.filter((p) => p.keeps).map((p) => p.code),
    offer = between && !data.projects.find((p) => p.code === to.project).asks,
    // One of the two stores has to be of a project of this person.
    others = (other) =>
      data.stores.filter(
        (x) =>
          x.id !== other?.id &&
          (!other ||
            ((other.mine || x.mine) &&
              (x.kind === "FUEL") === (other.kind === "FUEL") &&
              (x.project !== other.project || keeps.includes(x.project)))),
      );
  const into = (l) =>
      l.toItemId || data.items.find((i) => i.id === l.itemId)?.toItemId || "",
    set = (key, next) =>
      change(lines.map((l) => (l.key === key ? { ...l, ...next } : l))),
    ready =
      from &&
      to &&
      lines.every(
        (l) =>
          l.itemId &&
          Number(l.quantity) > 0 &&
          (!between || (into(l) && l.wbsCode)),
      );
  const pick = (label, value, choose, other) => (
    <label>
      {t(label)}
      <select
        required
        value={value}
        onChange={(e) => {
          choose(e.target.value);
          if (label === "From store") change([blank()]);
          else change(lines.map((l) => ({ ...l, toItemId: "", wbsCode: "" })));
        }}
      >
        <option value="">{t("Choose")}</option>
        {others(other).map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
            {many && " · " + x.project}
          </option>
        ))}
      </select>
    </label>
  );
  const buttons = [
    <button key="close" type="button" onClick={back}>
      {t("Cancel")}
    </button>,
    <button
      key="save"
      className="primary"
      form="transfer"
      disabled={busy || !ready}
    >
      {t(!between ? "Move stock" : offer ? "Offer" : "Send request")}
    </button>,
  ];
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Transfers and gate passes")}
        back={back}
      />
      <form
        id="transfer"
        className="procForm"
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          send(
            "",
            "POST",
            {
              fromStoreId,
              toStoreId,
              reason: f.reason,
              needBy: f.needBy || undefined,
              lines: lines.map((l) => ({
                itemId: l.itemId,
                quantityMilli: milli(l.quantity),
                ...(between && { toItemId: into(l), toWbsCode: l.wbsCode }),
              })),
            },
            (r) => go(transfersPath, "All", r.id, scope),
          );
        }}
      >
        <section className="panel padBox fields finForm">
          {pick("From store", fromStoreId, takeFrom, to)}
          {pick("To store", toStoreId, sendTo, from)}
          {from && to && !between && (
            <small className="wide">
              {t("Within one project the stock moves at once.")}
            </small>
          )}
        </section>
        {from &&
          to &&
          lines.map((l, i) => (
            <Line
              key={l.key}
              label={t("Line") + " " + (i + 1)}
              {...{ data, l, between, from, to, t }}
              toItemId={into(l)}
              set={(next) => set(l.key, next)}
              remove={
                lines.length > 1 &&
                (() => change(lines.filter((x) => x.key !== l.key)))
              }
            />
          ))}
        <section className="panel padBox fields finForm">
          <div className="wide">
            <button
              type="button"
              disabled={!ready}
              onClick={() => change([...lines, blank()])}
            >
              {t("Add a line")}
            </button>
          </div>
          <label>
            {t("Reason")}
            <input name="reason" required minLength={3} maxLength={300} />
          </label>
          {between && (
            <label>
              {t("Need by")}
              <input type="date" name="needBy" required min={todayIST()} />
            </label>
          )}
          {refused && <div className="wide">{refused}</div>}
          {!phone && <div className="wide finButtons">{buttons}</div>}
        </section>
      </form>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
    </div>
  );
}
function Line({ data, l, label, between, from, to, toItemId, set, remove, t }) {
  const item = data.items.find((i) => i.id === l.itemId),
    amount = milli(l.quantity || 0);
  const { data: said, error } = useServerData(
    !!item,
    "inv/transfers/check",
    "",
    {
      fromStoreId: from.id,
      toStoreId: to.id,
      itemId: l.itemId,
      toItemId,
      toWbsCode: l.wbsCode,
      quantityMilli: String(amount),
    },
    "",
    true,
  );
  const options = (rows) =>
    rows.map(([key, text]) => (
      <option key={key} value={key}>
        {text}
      </option>
    ));
  return (
    <section aria-label={label} className="panel padBox fields finForm">
      <label>
        {t("Item")}
        <select
          required
          value={item ? l.itemId : ""}
          onChange={(e) =>
            set({ itemId: e.target.value, toItemId: "", wbsCode: "" })
          }
        >
          <option value="">{t("Choose")}</option>
          {options(data.items.map((i) => [i.id, i.name]))}
        </select>
      </label>
      {item && (
        <label>
          {t("Quantity")} ({t(item.unit)}) · {t("Free")}{" "}
          {quantity(item.freeMilli, t(item.unit))}
          <input
            type="number"
            inputMode="decimal"
            required
            min="0.001"
            step="0.001"
            max={item.freeMilli / 1000}
            value={l.quantity}
            onChange={(e) => set({ quantity: e.target.value })}
          />
        </label>
      )}
      {between && item && (
        <label>
          {t("Received as")}
          <select
            required
            value={toItemId}
            onChange={(e) => set({ toItemId: e.target.value, wbsCode: "" })}
          >
            <option value="">{t("Choose")}</option>
            {options(
              data.toItems
                .filter((i) => i.unit.toLowerCase() === item.unit.toLowerCase())
                .map((i) => [i.id, i.name + " · " + i.code]),
            )}
          </select>
        </label>
      )}
      {between && toItemId && (
        <label>
          {t("For which work")}
          <select
            required
            value={l.wbsCode}
            onChange={(e) => set({ wbsCode: e.target.value })}
          >
            <option value="">
              {t(
                said && !said.works.length
                  ? "Not in the approved budget"
                  : "Choose",
              )}
            </option>
            {options(
              (said?.works ?? []).map((w) => [w.code, w.code + " · " + w.name]),
            )}
          </select>
        </label>
      )}
      {error && (
        <p className="wide" role="alert">
          {t(error.message ?? String(error))}
        </p>
      )}
      {said && amount > 0 && (
        <div
          className="wide procGate"
          role="status"
          data-tone={gateTone(said.result)}
        >
          {said.words && <b>{t(said.words)}</b>}
          {said.valuePaise !== null && (
            <small>
              {t("Value at today's average")} {cash(said.valuePaise)}
              {item?.ratePaise !== null &&
                " (" +
                  cash(item.ratePaise) +
                  " " +
                  t("per") +
                  " " +
                  t(item.unit) +
                  ")"}
            </small>
          )}
          {said.approvers.length > 0 && (
            <small>
              {t("Approval")}: {said.approvers.map(t).join(" → ")}
            </small>
          )}
          {said.stock.heldWords.map((w) => (
            <small key={w}>{t(w)}</small>
          ))}
        </div>
      )}
      {remove && (
        <div className="wide finButtons">
          <button type="button" onClick={remove}>
            {t("Remove")}
          </button>
        </div>
      )}
    </section>
  );
}
