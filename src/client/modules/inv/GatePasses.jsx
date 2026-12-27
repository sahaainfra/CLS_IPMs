import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useState } from "react";
import {
  approvalsPath,
  gatepassType,
  transfersPath,
} from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { todayIST } from "../../../shared/today";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fullDate } from "../fin/words";
import { milli, paise, Shell, useSend } from "../proc/parts";
import { PaperProtocol } from "./PaperProtocol";
import { Facts } from "./Issue";
import { Pages } from "./Issues";
import { Fields, Sheet } from "./Receipt";
import { Tabs } from "./Transfers";
import { quantity } from "./words";
const tab = { tab: "passes" },
  tone = (r) =>
    r.label.startsWith("Overdue") || ["REJECTED", "RETURNED"].includes(r.state)
      ? "Late"
      : r.state === "CLOSED" || r.label === "Left the site"
        ? "Done"
        : "Waiting";
export function GatePasses({ go, scope, t }) {
  const phone = usePhone(),
    [open, only] = useState(true),
    [page, turn] = useState(1),
    title = t("Transfers and gate passes"),
    back = () => go("/inv", "All", "", scope);
  const { data, error } = useServerData(
    true,
    "inv/gate-passes",
    "",
    { projectId: scope || "all", open: String(open), page: String(page) },
    "",
    true,
  );
  if (!data) return <Shell {...{ title, error, back, t }} />;
  const start = data.canCreate && (
    <button
      className="primary"
      onClick={() => go(transfersPath, "All", "", scope, { ...tab, q: "new" })}
    >
      {t("New gate pass")}
    </button>
  );
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Stores")}
        back={back}
        primary={start}
        phoneAction
      />
      <Tabs at="passes" {...{ go, scope, t }} />
      <div className="storesBar">
        <DeskTabs>
          {["To come back", "All"].map((label) => {
            const key = label !== "All";
            return (
              <button
                key={label}
                aria-pressed={open === key}
                className={open === key ? "active" : ""}
                onClick={() => {
                  only(key);
                  turn(1);
                }}
              >
                {t(label)} {key ? data.open : ""}
              </button>
            );
          })}
        </DeskTabs>
      </div>
      {data.rows.length ? (
        <TreeTable
          columns={[
            "Gate pass",
            "What leaves",
            "Goes to",
            "Out on",
            "Back by",
            "Value",
            "Status",
          ].map(t)}
          selected=""
          select={(id) =>
            go(
              transfersPath,
              "All",
              id,
              data.rows.find((r) => r.id === id).project,
              tab,
            )
          }
          groups={[
            {
              id: "passes",
              label: "",
              flat: true,
              items: data.rows.map((r) => ({
                id: r.id,
                title: phone ? r.reference + " · " + r.what : r.reference,
                detail: [
                  r.party,
                  r.dueOn && t("Back by") + " " + fullDate(r.dueOn),
                ]
                  .filter(Boolean)
                  .join(" · "),
                status: t(r.label),
                tone: tone(r),
                cells: [
                  r.what,
                  r.party,
                  <span key="out" className="procDate">
                    {r.outOn ? fullDate(r.outOn) : "—"}
                  </span>,
                  <span key="due" className="procDate">
                    {r.dueOn ? fullDate(r.dueOn) : t("Does not come back")}
                  </span>,
                  <span key="value" className="procDate">
                    {r.valuePaise === null ? "—" : cash(r.valuePaise)}
                  </span>,
                  <span key="status" className={"status " + tone(r)}>
                    {t(r.label)}
                  </span>,
                ],
              })),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">
          {t(open ? "Nothing is out" : "No gate passes here")}
        </p>
      )}
      <Pages page={data.page} turn={turn} t={t} />
      {phone && start && <PhoneActionBar t={t}>{start}</PhoneActionBar>}
    </div>
  );
}
export function GatePass({ actor, route, go, scope, hasPath, t }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [sheet, show] = useState(""),
    { data, error } = useServerData(
      true,
      "inv/gate-passes/" + route.id,
      "",
      undefined,
      String(version),
      true,
    );
  const title = t("Gate passes"),
    back = () => go(transfersPath, "All", "", scope, tab);
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const again = () => {
      show("");
      refresh((n) => n + 1);
    },
    buttons = [
      data.canReturn && (
        <button
          key="back"
          type="button"
          className="primary"
          onClick={() => show("back")}
        >
          {t("Mark returned")}
        </button>
      ),
      <button key="print" type="button" onClick={() => show("print")}>
        {t("Print")}
      </button>,
    ].filter(Boolean);
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={data.reference}
        parent={title}
        back={back}
        status={t(data.label)}
        primary={<>{buttons}</>}
        phoneAction
      />
      {data.waitingWith && (
        <p className="panel padBox storesBand" data-tone="Waiting">
          {t("Waiting with")} {data.waitingWith.names.join(", ")}
        </p>
      )}
      <Facts
        t={t}
        rows={[
          ["Goes to", data.party],
          ["Reason", data.reason],
          [
            "Kind",
            t(data.returnable ? "Comes back" : "Does not come back") +
              (data.forSale ? " · " + t("For sale") : ""),
          ],
          ["Store", data.store],
          ["Vehicle", data.vehicleNo],
          ["Made by", data.madeBy + " · " + fullDate(data.madeAt)],
          ["Out on", data.outAt && fullDate(data.outAt)],
          ["Back on", data.backAt && fullDate(data.backAt)],
          ["Value", data.amountPaise !== null && cash(data.amountPaise)],
        ]}
      />
      <ul className="panel procCards storesLines">
        {data.lines.map((l) => (
          <li key={l.id}>
            <div>
              <b>{l.description}</b>
              <span>{quantity(l.quantityMilli, t(l.unit))}</span>
            </div>
            <small>
              {[
                l.dueOn && t("Back by") + " " + fullDate(l.dueOn),
                l.returnedMilli > 0 &&
                  t("Came back") +
                    " " +
                    quantity(l.returnedMilli, t(l.unit)) +
                    ", " +
                    fullDate(l.returnedOn),
                l.valuePaise > 0 && cash(l.valuePaise),
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </li>
        ))}
      </ul>
      {(data.sent || hasPath(approvalsPath)) && (
        <PaperProtocol
          key={version}
          docType={gatepassType}
          docId={data.id}
          language={actor.language}
          onChange={again}
        />
      )}
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {sheet === "back" && (
        <Back {...{ data, t }} close={() => show("")} done={again} />
      )}
      {sheet === "print" && (
        <PrintSheet
          path={"inv/gate-passes/" + data.id + "/print"}
          fileName={data.reference + ".pdf"}
          language={actor.language}
          close={() => show("")}
          t={t}
        />
      )}
    </div>
  );
}
function Back({ data, close, done, t }) {
  const { busy, error, send } = useSend("inv/gate-passes/" + data.id, t),
    out = data.lines.filter((l) => l.quantityMilli > l.returnedMilli);
  return (
    <Sheet label={t("Mark returned")} {...{ close, t }}>
      <Fields
        {...{ busy, error, t }}
        label="Mark returned"
        submit={(f) =>
          send(
            "/return",
            "POST",
            {
              lines: out
                .map((l) => ({
                  lineId: l.id,
                  quantityMilli: milli(f[l.id] || 0),
                }))
                .filter((l) => l.quantityMilli > 0),
            },
            done,
          )
        }
      >
        {out.map((l) => (
          <label key={l.id}>
            {l.description} ({t(l.unit)})
            <input
              name={l.id}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.001"
              max={(l.quantityMilli - l.returnedMilli) / 1000}
              defaultValue={(l.quantityMilli - l.returnedMilli) / 1000}
            />
          </label>
        ))}
      </Fields>
    </Sheet>
  );
}
const blank = () => ({
  key: crypto.randomUUID(),
  itemId: "",
  description: "",
  unit: "Nos",
  quantity: "",
  value: "",
  dueOn: "",
});
// "new~<store>~<item>~<quantity>~<sale or vendor>" comes from Stock ageing.
export function NewPass({ route, go, scope, t }) {
  const [, place = "", item = "", amount = "", why = ""] = route.q.split("~");
  const phone = usePhone(),
    [chosen, choose] = useState(scope || "all"),
    [kind, pick] = useState(why ? "NOT_RETURNABLE" : "RETURNABLE"),
    [sale, sell] = useState(why === "sale"),
    [storeId, take] = useState(place),
    [lines, change] = useState(() => [
      { ...blank(), itemId: item, quantity: amount },
    ]),
    { busy, send, error: refused } = useSend("inv/gate-passes", t),
    title = t("New gate pass"),
    back = () => go(transfersPath, "All", "", scope, tab);
  const { data, error } = useServerData(
    true,
    "inv/gate-passes/start",
    "",
    { projectId: chosen },
    "",
    true,
  );
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const store = data.stores.find((x) => x.id === storeId) ?? data.stores[0],
    items = data.items.filter((i) => i.storeId === store?.id),
    returnable = kind === "RETURNABLE",
    set = (key, next) =>
      change(lines.map((l) => (l.key === key ? { ...l, ...next } : l)));
  const buttons = [
    <button key="close" type="button" onClick={back}>
      {t("Cancel")}
    </button>,
    <button key="save" className="primary" form="pass" disabled={busy}>
      {t("Make gate pass")}
    </button>,
  ];
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Gate passes")}
        back={back}
        project={
          data.projects.length > 1 && (
            <select
              className="singleProject"
              aria-label={t("Project")}
              value={data.project}
              onChange={(e) => {
                choose(e.target.value);
                take("");
                change([blank()]);
              }}
            >
              {data.projects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          )
        }
      />
      <DeskTabs className="storesTabs" label={t("Kind")}>
        {[
          ["RETURNABLE", "Comes back"],
          ["NOT_RETURNABLE", "Does not come back"],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={kind === key}
            onClick={() => pick(key)}
          >
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      <form
        id="pass"
        className="procForm"
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          send(
            "",
            "POST",
            {
              storeId: store.id,
              kind,
              forSale: !returnable && sale,
              partyName: f.party,
              vehicleNo: f.vehicle || undefined,
              reason: f.reason,
              lines: lines.map((l) => ({
                ...(l.itemId
                  ? { itemId: l.itemId }
                  : { description: l.description, unit: l.unit }),
                quantityMilli: milli(l.quantity),
                valuePaise: paise(l.value),
                ...(returnable && { expectedBackOn: l.dueOn }),
              })),
            },
            (r) => go(transfersPath, "All", r.id, r.project, tab),
          );
        }}
      >
        <section className="panel padBox fields finForm">
          <label>
            {t("Store")}
            <select value={store?.id} onChange={(e) => take(e.target.value)}>
              {data.stores.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Goes to")}
            <input name="party" required minLength={3} maxLength={120} />
          </label>
          <label>
            {t("Vehicle number")}
            <input name="vehicle" maxLength={20} />
          </label>
          <label>
            {t("Reason")}
            <input
              name="reason"
              required
              minLength={3}
              maxLength={300}
              defaultValue={
                why && t(why === "sale" ? "Sold as scrap" : "Return to vendor")
              }
            />
          </label>
          {!returnable && (
            <label className="storesTick">
              <input
                type="checkbox"
                checked={sale}
                onChange={(e) => sell(e.target.checked)}
              />
              {t("For sale")}
            </label>
          )}
        </section>
        {lines.map((l, i) => (
          <section
            key={l.key}
            aria-label={t("Line") + " " + (i + 1)}
            className="panel padBox fields finForm"
          >
            <label>
              {t("Stock item")}
              <select
                value={l.itemId}
                onChange={(e) => set(l.key, { itemId: e.target.value })}
              >
                <option value="">{t("Not a stock item")}</option>
                {items.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            {!l.itemId && (
              <>
                <label>
                  {t("What leaves")}
                  <input
                    required
                    minLength={3}
                    maxLength={200}
                    value={l.description}
                    onChange={(e) =>
                      set(l.key, { description: e.target.value })
                    }
                  />
                </label>
                <label>
                  {t("Unit")}
                  <input
                    required
                    maxLength={20}
                    value={l.unit}
                    onChange={(e) => set(l.key, { unit: e.target.value })}
                  />
                </label>
              </>
            )}
            <label>
              {t("Quantity")}
              {l.itemId &&
                " (" +
                  t(items.find((x) => x.id === l.itemId)?.unit ?? "") +
                  ")"}
              <input
                type="number"
                inputMode="decimal"
                required
                min="0.001"
                step="0.001"
                value={l.quantity}
                onChange={(e) => set(l.key, { quantity: e.target.value })}
              />
            </label>
            <label>
              {t("Value ₹")}
              <input
                type="number"
                inputMode="decimal"
                required
                min={sale && !returnable ? "0.01" : "0"}
                step="0.01"
                value={l.value}
                onChange={(e) => set(l.key, { value: e.target.value })}
              />
            </label>
            {returnable && (
              <label>
                {t("Back by")}
                <input
                  type="date"
                  required
                  min={todayIST()}
                  value={l.dueOn}
                  onChange={(e) => set(l.key, { dueOn: e.target.value })}
                />
              </label>
            )}
            {lines.length > 1 && (
              <div className="wide finButtons">
                <button
                  type="button"
                  onClick={() => change(lines.filter((x) => x.key !== l.key))}
                >
                  {t("Remove")}
                </button>
              </div>
            )}
          </section>
        ))}
        <section className="panel padBox fields finForm">
          <div className="wide">
            <button type="button" onClick={() => change([...lines, blank()])}>
              {t("Add a line")}
            </button>
          </div>
          <small className="wide">
            {t(
              returnable
                ? "From ₹50,000.00 the Project Manager approves."
                : sale
                  ? "The Project Manager and Finance approve."
                  : "The Project Manager approves.",
            )}
          </small>
          {refused && <div className="wide">{refused}</div>}
          {!phone && <div className="wide finButtons">{buttons}</div>}
        </section>
      </form>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
    </div>
  );
}
