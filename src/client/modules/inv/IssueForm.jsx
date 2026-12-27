import { Draft, saveDraft, useDrafts } from "./Drafts";
import { useState } from "react";
import { issueKinds, issuesPath } from "../../../shared/stores";
import { todayIST } from "../../../shared/today";
import { MachineBadge } from "../../platform/design/MachineBadge";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { gateTone, milli, Shell } from "../proc/parts";
import { PhotoRow, usePhotos } from "./Documents";
import { ScanItem } from "./ScanItem";
import { quantity } from "./words";
import "../rmc/operations.css";
export function NewIssue({ actor, route, go, scope, t }) {
  // "new~<requisition>" opens the lines of one requisition.
  const requisition = route.q.split("~")[1] ?? "",
    [chosen, choose] = useState(scope && scope !== "all" ? scope : "all"),
    [kind, pick] = useState(""),
    title = t("New issue"),
    back = () => go(issuesPath, "All", "", scope),
    now = kind || "WBS";
  const { data, error } = useServerData(
    true,
    "inv/issues/start",
    "",
    { projectId: chosen, kind: now },
    "",
    false,
  );
  if (error) return <Shell {...{ title, back, error, t }} />;
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Issues")}
        back={back}
        project={
          data?.projects.length > 1 && (
            <select
              className="singleProject"
              aria-label={t("Project")}
              value={data.project}
              onChange={(e) => choose(e.target.value)}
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
      <div className="storesKinds" role="group" aria-label={t("Kind")}>
        {Object.entries(issueKinds).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={now === key}
            onClick={() => pick(key)}
          >
            {t(label)}
          </button>
        ))}
      </div>
      {data ? (
        <Form
          key={data.project + now}
          {...{ data, kind: now, requisition, actor, t }}
          close={back}
          done={(r) => go(issuesPath, "All", r.id, r.project)}
        />
      ) : (
        <p className="panel padBox" role="status">
          {t("Loading")}
        </p>
      )}
    </div>
  );
}
const blank = () => ({
  key: crypto.randomUUID(),
  itemKey: "",
  wbsCode: "",
  quantity: "",
  returnable: false,
  dueOn: "",
});
const Choice = ({ label, value, change, options, empty = "", ...more }) => (
  <label>
    {label}
    <select
      required
      value={value}
      onChange={(e) => change(e.target.value)}
      {...more}
    >
      {empty && <option value="">{empty}</option>}
      {options.map(([key, text]) => (
        <option key={key} value={key}>
          {text}
        </option>
      ))}
    </select>
  </label>
);
const Amount = ({ label, value, change, ...more }) => (
  <label>
    {label}
    <input
      type="number"
      inputMode="decimal"
      min="0.001"
      step="0.001"
      required
      value={value}
      onChange={(e) => change(e.target.value)}
      {...more}
    />
  </label>
);
function Form({ data, kind, requisition, actor, close, done, t }) {
  const drafts = useDrafts(actor, data.project, "inv/issues", done),
    phone = usePhone(),
    photos = usePhotos(),
    [partner, setPartner] = useState(""),
    [workOrderId, setOrder] = useState(""),
    [sending, lock] = useState(false),
    [failed, fail] = useState("");
  const requests = [
      ...new Map((data.lines ?? []).map((l) => [l.reference, l.raisedBy.id])),
    ],
    first = requests.find(([r]) => r === requisition) ?? requests[0] ?? [];
  const [reference, refer] = useState(first[0] ?? ""),
    [given, give] = useState({}),
    [lines, change] = useState(() => [blank()]),
    [receiver, receive] = useState(first[1] ?? data.receivers?.[0]?.id ?? ""),
    [machineId, take] = useState(""),
    [storeId, choose] = useState(data.stores[0]?.id ?? "");
  const open = (data.lines ?? []).filter((l) => l.reference === reference),
    set = (key, next) =>
      change((all) => all.map((l) => (l.key === key ? { ...l, ...next } : l))),
    machine = data.machines?.find((m) => m.id === machineId),
    itemOf = (l) =>
      data.items?.find((i) => i.storeId + i.id === l.itemKey) ?? null;
  const ready =
    kind === "WBS"
      ? open.some((l) => milli(given[l.id] ?? l.allocatedMilli / 1000) > 0)
      : kind === "MACHINE"
        ? !!machine
        : lines.every(
            (l) => l.itemKey && l.wbsCode && Number(l.quantity) > 0,
          ) &&
          (kind !== "SUBCON" ||
            photos.photos.some((p) => p.purpose === "HANDOVER"));
  async function submit(e) {
    e.preventDefault();
    if (drafts.length || sending) return;
    const f = Object.fromEntries(new FormData(e.currentTarget));
    lock(true);
    fail("");
    try {
      const body = {
        kind,
        note: f.note || undefined,
        issuedTo:
          kind === "SUBCON"
            ? { name: f.name, mobile: f.mobile || undefined }
            : receiver || undefined,
        ...{
          WBS: () => ({
            storeId: open[0].storeId,
            lines: open
              .map((l) => ({
                requisitionLineId: l.id,
                quantityMilli: milli(given[l.id] ?? l.allocatedMilli / 1000),
              }))
              .filter((l) => l.quantityMilli > 0),
          }),
          MACHINE: () => ({
            storeId,
            machineId,
            meterMilli: milli(f.meter),
            operator: f.operator,
            lines: [{ itemId: f.fuel, quantityMilli: milli(f.quantity) }],
          }),
        }[kind]?.(),
        ...(["PLANT", "SUBCON"].includes(kind) && {
          storeId: itemOf(lines[0]).storeId,
          plantId: f.plantId,
          subcontractorId: f.subcontractorId, workOrderId,gatePassId:f.gatePassId||undefined,
          lines: lines.map((l) => ({
            storeId: itemOf(l).storeId,
            itemId: itemOf(l).id,
            requisitionLineId:l.requisitionLineId||undefined,
            wbsCode: l.wbsCode,
            quantityMilli: milli(l.quantity),
            ...(l.returnable && { returnable: true, dueOn: l.dueOn }),
          })),
        }),
      };
      await saveDraft(actor, data.project, "inv/issues", body, photos.photos);
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  const buttons = [
    <button key="close" type="button" onClick={close}>
      {t("Cancel")}
    </button>,
    <button
      key="save"
      className="primary"
      form="issue"
      disabled={drafts.length > 0 || sending || !ready}
    >
      {t("Post issue")}
    </button>,
  ];
  const nothing = {
    WBS: !requests.length && "Nothing is allocated to a requisition",
    PLANT: !data.plants?.length && "No batching plant on this project",
    MACHINE: !data.items?.length && "No diesel in a fuel tank",
    SUBCON: !data.subcontractors?.length && "No subcontractor on this project",
  }[kind];
  if (nothing)
    return (
      <>
        {drafts.map((item) => (
          <Draft key={item.key} {...{ item, t }} />
        ))}
        <p className="panel padBox">{t(nothing)}</p>
      </>
    );
  return (
    <form id="issue" className="procForm" onSubmit={submit}>
      {drafts.map((item) => (
        <Draft key={item.key} {...{ item, t }} />
      ))}
      {kind === "WBS" && (
        <section className="panel padBox fields finForm">
          <Choice
            label={t("Requisition")}
            value={reference}
            change={(r) => {
              refer(r);
              give({});
              receive(requests.find(([x]) => x === r)[1]);
            }}
            options={requests.map(([r]) => [r, r])}
          />
          {open.map((l) => (
            <div key={l.id} className="wide storesOut">
              <b>{l.item}</b>
              <small>
                {[l.wbsCode, l.work, l.store].filter(Boolean).join(" · ")}
              </small>
              <Amount
                label={
                  t("Quantity") +
                  " (" +
                  t(l.unit) +
                  ") · " +
                  t("Allocated") +
                  " " +
                  quantity(l.allocatedMilli, t(l.unit))
                }
                min="0"
                max={l.allocatedMilli / 1000}
                value={given[l.id] ?? String(l.allocatedMilli / 1000)}
                change={(v) => give({ ...given, [l.id]: v })}
              />
              <Check
                {...{ data, kind, t }}
                line={{ ...l, wbsCode: l.wbsCode }}
                milli={milli(given[l.id] ?? l.allocatedMilli / 1000)}
                kept
              />
            </div>
          ))}
        </section>
      )}
      {kind === "MACHINE" && (
        <>
          <div className="rmcMachines" role="group" aria-label={t("Machine")}>
            {data.machines.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={m.id === machineId}
                onClick={() => take(m.id)}
              >
                <MachineBadge
                  machine={{ machineType: m.machineType }}
                  size={32}
                />
                <span>
                  <b>{m.tag}</b>
                  <small>{m.name}</small>
                </span>
              </button>
            ))}
          </div>
          {machine && (
            <Fuel key={machineId} {...{ data, machine, storeId, choose, t }} />
          )}
        </>
      )}
      {["PLANT", "SUBCON"].includes(kind) &&
        lines.map((l, i) => (
          <Line
            key={l.key}
            {...{ data, kind, l, t }}
            label={t("Line") + " " + (i + 1)}
            item={itemOf(l)}
            set={(next) => set(l.key, next)}
            remove={
              lines.length > 1 &&
              (() => change(lines.filter((x) => x.key !== l.key)))
            }
          />
        ))}
      <div className="panel padBox fields finForm">
        {["PLANT", "SUBCON"].includes(kind) && (
          <div className="wide">
            <button
              type="button"
              disabled={!lines.every((l) => l.itemKey && l.wbsCode)}
              onClick={() => change([...lines, blank()])}
            >
              {t("Add a line")}
            </button>
            <ScanItem
              t={t}
              found={({ storeId, itemId }) => {
                const itemKey = storeId + itemId;
                if (!data.items.some((i) => i.storeId + i.id === itemKey))
                  throw Error("Not in stock");
                const last = lines.at(-1);
                change([
                  ...(last.itemKey ? lines : lines.slice(0, -1)),
                  { ...blank(), itemKey },
                ]);
              }}
            />
          </div>
        )}
        {kind === "PLANT" && (
          <label>
            {t("Batching plant")}
            <select name="plantId">
              {data.plants.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind === "SUBCON" && (
          <>
            <label>
              {t("Subcontractor")}
              <select name="subcontractorId" required value={partner} onChange={e=>{setPartner(e.target.value);setOrder("")}}>
                <option value="">{t("Choose")}</option>
                {data.subcontractors.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {data.workOrders?.some(o=>o.partnerId===partner)&&<label>
              {t("Work order")}
              <select value={workOrderId} onChange={e=>setOrder(e.target.value)} required>
                <option value="">{t("Choose")}</option>
                {data.workOrders.filter(o=>o.partnerId===partner).map(o=><option key={o.id} value={o.id}>{o.reference}</option>)}
              </select>
              {data.gatePasses?.some(x=>x.party===data.subcontractors.find(p=>p.id===partner)?.name)&&<label>{t("Gate pass")}<select name="gatePassId"><option value="">—</option>{data.gatePasses.filter(x=>x.party===data.subcontractors.find(p=>p.id===partner)?.name).map(x=><option key={x.id} value={x.id}>{x.reference}</option>)}</select></label>}
              {data.workOrders.find(o=>o.id===workOrderId)?.freeIssue.map(l=><small key={l.itemId}>{l.name} · {l.wbsCode} · {l.allowanceBp/100} %</small>)}
            </label>}
            <label>
              {t("Receiver")}
              <input name="name" required minLength={3} maxLength={80} />
            </label>
            <label>
              {t("Mobile for the code")}
              <input
                name="mobile"
                type="tel"
                inputMode="numeric"
                pattern="[0-9]{10}"
                maxLength={10}
              />
            </label>
          </>
        )}
        {data.receivers && (
          <Choice
            label={t("Receiver")}
            value={receiver}
            change={receive}
            options={[
              ...data.receivers.map((r) => [r.id, r.name]),
              // The person who asked may hold another role.
              ...(data.lines ?? [])
                .filter(
                  (l) =>
                    l.reference === reference &&
                    !data.receivers.some((r) => r.id === l.raisedBy.id),
                )
                .slice(0, 1)
                .map((l) => [l.raisedBy.id, l.raisedBy.name]),
            ]}
          />
        )}
        <label>
          {t("Note")}
          <input name="note" maxLength={300} />
        </label>
        <div className="wide storesTakes">
          <PhotoRow
            {...{ actor, t }}
            project={data.project}
            taken={photos}
            purposes={[
              ...(kind === "SUBCON" ? [["HANDOVER", "Handover photo"]] : []),
              ["RECEIVER", "Receiver photo"],
            ]}
          />
        </div>
        {failed && (
          <div className="wide">
            <p role="alert">{t(failed)}</p>
          </div>
        )}
        {!phone && <div className="wide finButtons">{buttons}</div>}
      </div>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
    </form>
  );
}
function Fuel({ data, machine, storeId, choose, t }) {
  const fuels = data.items.filter((i) => i.storeId === storeId),
    [fuel, pick] = useState(fuels[0]?.id ?? ""),
    [litres, pour] = useState(""),
    item = fuels.find((i) => i.id === fuel);
  return (
    <section className="panel padBox fields finForm">
      {data.stores.length > 1 && (
        <Choice
          label={t("Tank")}
          value={storeId}
          change={choose}
          options={data.stores.map((s) => [s.id, s.name])}
        />
      )}
      <Choice
        label={t("Item")}
        name="fuel"
        value={fuel}
        change={pick}
        options={fuels.map((i) => [i.id, i.name])}
      />
      <Amount
        label={t("Quantity") + (item ? " (" + t(item.unit) + ")" : "")}
        name="quantity"
        value={litres}
        change={pour}
      />
      <label>
        {t(
          machine.meter === "KM" ? "Meter reading, km" : "Meter reading, hours",
        )}
        {machine.lastMilli !== null &&
          " · " +
            t("Last reading") +
            " " +
            quantity(machine.lastMilli, "").trim()}
        <input
          name="meter"
          type="number"
          inputMode="decimal"
          min={(machine.lastMilli ?? 0) / 1000}
          step="0.001"
          required
        />
      </label>
      <label>
        {t("Operator")}
        <input
          name="operator"
          required
          maxLength={80}
          defaultValue={machine.operator}
        />
      </label>
      {item && (
        <Check
          {...{ data, t }}
          kind="MACHINE"
          line={{ itemId: fuel, storeId, unit: item.unit }}
          milli={milli(litres || 0)}
        />
      )}
    </section>
  );
}
function Line({ data, kind, l, label, item, set, remove, t }) {
  const works = useServerData(!!item, "inv/issues/works", "", {
    projectId: data.project,
    itemId: item?.id ?? "",
  });
  return (
    <section aria-label={label} className="panel padBox fields finForm">
      <Choice
        label={t("Item")}
        value={l.itemKey}
        change={(itemKey) => set({ itemKey, wbsCode: "",requisitionLineId:"" })}
        empty={t("Choose")}
        options={data.items.map((i) => [
          i.storeId + i.id,
          i.name + (data.stores.length > 1 ? " · " + i.store : ""),
        ])}
      />
      {item && (
        <Choice
          label={t("For which work")}
          value={l.wbsCode}
          change={(wbsCode) => set({ wbsCode,requisitionLineId:"" })}
          empty={t(
            works.data && !works.data.length
              ? "Not in the approved budget"
              : "Choose",
          )}
          options={(works.data ?? []).map((w) => [
            w.code,
            w.code + " · " + w.name,
          ])}
        />
      )}
      {item && (
        <Amount
          label={t("Quantity") + " (" + t(item.unit) + ")"}
          value={l.quantity}
          change={(v) => set({ quantity: v })}
        />
      )}
      {item && (
        <Check
          {...{ data, kind, t }}
          line={{
            ...l,
            itemId: item.id,
            storeId: item.storeId,
            unit: item.unit,
          }}
          milli={milli(l.quantity || 0)}
        />
      )}
      {kind === "SUBCON" && item && data.allocations?.some(x=>x.itemId===item.id&&x.storeId===item.storeId&&x.wbsCode===l.wbsCode)&&
        <label>{t("Requisition")}<select value={l.requisitionLineId||""} onChange={e=>set({requisitionLineId:e.target.value})}><option value="">{t("Free")}</option>
        {data.allocations.filter(x=>x.itemId===item.id&&x.storeId===item.storeId&&x.wbsCode===l.wbsCode).map(x=><option key={x.id} value={x.id}>{x.reference} · {quantity(x.allocatedMilli,x.unit)}</option>)}</select></label>}
      {kind === "SUBCON" && item && (
        <label className="storesTick">
          <input
            type="checkbox"
            checked={l.returnable}
            onChange={(e) => set({ returnable: e.target.checked })}
          />
          {t("Returnable")}
        </label>
      )}
      {l.returnable && (
        <label>
          {t("Comes back by")}
          <input
            type="date"
            required
            min={todayIST()}
            value={l.dueOn}
            onChange={(e) => set({ dueOn: e.target.value })}
          />
        </label>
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
// The stock and the budget's words of a line, as the quantity is typed.
function Check({ data: start, kind, line, milli: amount, kept = false, t }) {
  const { data } = useServerData(
    amount > 0 && (kind === "MACHINE" || !!line.wbsCode),
    "inv/issues/check",
    "",
    {
      projectId: start.project,
      kind,
      storeId: line.storeId,
      itemId: line.itemId,
      wbsCode: line.wbsCode ?? "",
      quantityMilli: String(amount),
    },
    "",
    true,
  );
  if (!data || !amount) return null;
  const { stock } = data;
  return (
    <div
      className="wide procGate"
      role="status"
      data-tone={gateTone(data.result)}
    >
      <b>{t(data.words)}</b>
      <small>
        {[
          ["In stock", stock.stockMilli],
          !kept && ["Free", stock.freeMilli],
          stock.heldMilli > 0 && ["On hold", stock.heldMilli],
        ]
          .filter(Boolean)
          .map(([label, v]) => t(label) + " " + quantity(v, t(line.unit)))
          .join(" · ")}
        {data.oldestWeek &&
          " · " + t("Oldest lot: week") + " " + data.oldestWeek}
      </small>
      {stock.heldWords.map((w) => (
        <small key={w}>{t(w)}</small>
      ))}
      {data.ask && (
        <small>
          {t("Ask for a budget revision")}: {data.ask}
        </small>
      )}
    </div>
  );
}
