import { useRef, useState } from "react";
import { Check } from "lucide-react";
import { grnPhotos, receiptsPath, rejectReasons } from "../../../shared/stores";
import {
  discard,
  enqueue,
  ownerKey,
  syncItem,
} from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { PhotoField } from "../../platform/forms/capture";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { fullDate } from "../fin/words";
import { milli, paise, Shell } from "../proc/parts";
import { ScanItem } from "./ScanItem";
import { quantity } from "./words";
const day = 86400000;
export const ageOf = (madeOn, on) =>
  Math.round((Date.parse(on) - Date.parse(madeOn)) / day);
// A receipt with its photos waits in the queue of the phone. Without signal it
// leaves later; what the server refuses stays in the form.
function useReceipt(actor, project, t) {
  const [busy, lock] = useState(false),
    [error, fail] = useState(""),
    key = useRef("");
  async function save(body, photos, post, done) {
    lock(true);
    fail("");
    key.current ||= crypto.randomUUID();
    const item = {
      key: key.current,
      owner: ownerKey(actor),
      grn: {
        body,
        post,
        projectId: project,
        photos: Object.fromEntries(
          Object.entries(photos).map(([k, { file, facts }]) => [
            k,
            { file, facts },
          ]),
        ),
      },
    };
    try {
      await enqueue(item);
      const { queued, result } = await syncItem(item, sendFile);
      key.current = "";
      done(queued ? null : result);
    } catch (e) {
      key.current = "";
      await discard(item);
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return { busy, save, error: error && <p role="alert">{t(error)}</p> };
}
// The buttons need short words: three stand beside each other on a phone.
const short = {
  CHALLAN: "Challan",
  MATERIAL: "Material",
  WEIGHBRIDGE: "Weighbridge",
  GATE: "Going out",
};
export function Photos({ actor, project, photos, add, purposes, t }) {
  return (
    <div className="storesPhotos">
      {purposes.map((purpose) => (
        <div key={purpose}>
          <PhotoField
            label={t(short[purpose])}
            language={actor.language}
            context={{ projectId: project, purpose }}
            receive={(photo) => add(purpose, photo)}
          />
          {photos[purpose] && (
            <span className="storesTaken">
              {photos[purpose].photo && (
                <img
                  src={photos[purpose].photo}
                  alt={t(grnPhotos[purpose] ?? "Going out")}
                />
              )}
              <Check size={16} aria-hidden="true" />
              <small>{t("Photo added")}</small>
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
// What Stores keeps of a quantity that is counted in the order's unit.
export const inStockUnit = (milli, factorMicro) =>
  Math.round((milli * factorMicro) / 1e6);
const Number_ = ({ label, value, change, note = "", ...more }) => (
  <label>
    {label}
    <input
      type="number"
      inputMode="decimal"
      min="0"
      step="0.001"
      value={value}
      onChange={(e) => change(e.target.value)}
      {...more}
    />
    {note && <small>{note}</small>}
  </label>
);
// Delivered, accepted and what happened to the difference. An order in another
// unit than the store shows the stock quantity beside each.
export function Quantities({
  value,
  change,
  unit,
  stock = null,
  shelfLifeDays,
  today,
  t,
}) {
  const beside = (text) =>
    stock && Number(text) > 0
      ? t("In stock") +
        ": " +
        quantity(inStockUnit(milli(text), stock.factorMicro), t(stock.unit))
      : "";
  const rest =
    value.accepted === ""
      ? 0
      : milli(value.delivered || 0) - milli(value.accepted || 0);
  return (
    <>
      <Number_
        label={t("Delivered") + " (" + unit + ")"}
        required
        min="0.001"
        value={value.delivered}
        change={(delivered) => change({ delivered })}
        note={beside(value.delivered)}
      />
      <Number_
        label={t("Accepted") + " (" + unit + ")"}
        placeholder={value.delivered}
        max={value.delivered || undefined}
        value={value.accepted}
        change={(accepted) => change({ accepted })}
        note={beside(value.accepted || value.delivered)}
      />
      {rest > 0 && (
        <>
          <label>
            {t("The rest")} {quantity(rest, unit)}
            <select
              value={value.rest}
              onChange={(e) => change({ rest: e.target.value })}
            >
              <option value="SHORT">{t("Short")}</option>
              <option value="REJECTED">{t("Rejected")}</option>
            </select>
          </label>
          {value.rest === "REJECTED" && (
            <label>
              {t("Reason")}
              <select
                required
                value={value.reason}
                onChange={(e) => change({ reason: e.target.value })}
              >
                <option value="">{t("Choose")}</option>
                {rejectReasons.map((r) => (
                  <option key={r} value={r}>
                    {t(r)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      {shelfLifeDays > 0 && (
        <label>
          {t("Manufacture date")}
          <input
            type="date"
            required
            max={today}
            value={value.madeOn}
            onChange={(e) => change({ madeOn: e.target.value })}
          />
          {value.madeOn && (
            <small
              className={
                ageOf(value.madeOn, today) * 2 > shelfLifeDays ? "procLate" : ""
              }
            >
              {t(`${ageOf(value.madeOn, today)} days old`)}
            </small>
          )}
        </label>
      )}
    </>
  );
}
export const blank = {
  delivered: "",
  accepted: "",
  rest: "SHORT",
  reason: "",
  madeOn: "",
  weighed: "",
};
export const amounts = (v) => {
  const deliveredMilli = milli(v.delivered),
    acceptedMilli = v.accepted === "" ? deliveredMilli : milli(v.accepted),
    rest = deliveredMilli - acceptedMilli;
  return {
    deliveredMilli,
    acceptedMilli,
    rejectedMilli: v.rest === "REJECTED" ? Math.max(0, rest) : 0,
    rejectReason: v.rest === "REJECTED" ? v.reason : undefined,
    madeOn: v.madeOn || undefined,
    weighedMilli: v.weighed ? milli(v.weighed) : undefined,
  };
};
const Papers = ({ today, papers, change, photos, unit, value, set, t }) => (
  <>
    <label>
      {t("Challan no.")}
      <input
        required
        maxLength={40}
        value={papers.challanNo}
        onChange={(e) => change({ challanNo: e.target.value })}
      />
    </label>
    <label>
      {t("Challan date")}
      <input
        type="date"
        max={today}
        value={papers.challanDate ?? today}
        onChange={(e) => change({ challanDate: e.target.value })}
      />
    </label>
    <label>
      {t("Vehicle no.")}
      <input
        maxLength={20}
        value={papers.vehicleNo}
        onChange={(e) => change({ vehicleNo: e.target.value })}
      />
    </label>
    {photos.WEIGHBRIDGE && (
      <Number_
        label={t("Weighbridge quantity") + " (" + unit + ")"}
        value={value.weighed}
        change={(weighed) => set({ weighed })}
      />
    )}
  </>
);
const noPapers = {
  challanNo: "",
  challanDate: null,
  vehicleNo: "",
};
const Saved = ({ t, back, title }) => (
  <div className="finMaster procPage storesPage">
    <PageHeader t={t} title={title} parent={t("Goods received")} back={back} />
    <p className="panel padBox" role="status">
      {t("Saved on this phone. It is sent when there is signal.")}
    </p>
  </div>
);
// Material against a delivery of an approved order.
export function OrderReceipt({ actor, route, go, scope, loadId, t }) {
  const phone = usePhone(),
    project = route.project || scope,
    [value, update] = useState(blank),
    [papers, write] = useState(noPapers),
    [photos, keep] = useState(/** @type {Record<string, any>} */ ({})),
    [store, place] = useState(""),
    [bin, choose] = useState(""),
    [kept, stay] = useState(false),
    { busy, save, error: refused } = useReceipt(actor, project, t);
  const { data, error } = useServerData(true, "inv/grn/expected", "", {
    projectId: project,
  });
  const back = () => go(receiptsPath, "All", "", scope, { q: "expected" }),
    title = t("Receive");
  const load = data?.rows.find((r) => r.scheduleId === loadId);
  if (kept) return <Saved {...{ t, back, title }} />;
  if (!load)
    return (
      <Shell
        {...{ title, back, t }}
        error={error ?? (data && Error("This delivery is not open any more"))}
      />
    );
  const unit = t(load.unit),
    stock = load.factorMicro
      ? { unit: load.stockUnit, factorMicro: load.factorMicro }
      : null,
    storeId = store || load.storeId || data.stores[0]?.id,
    bins = data.stores.find((x) => x.id === storeId)?.bins ?? [],
    { acceptedMilli } = amounts(value),
    over = acceptedMilli > load.mostMilli,
    why = photos.CHALLAN ? "" : t("Add the challan photo");
  const set = (next) => update((v) => ({ ...v, ...next }));
  function submit(e) {
    e.preventDefault();
    const post = e.nativeEvent.submitter?.value === "post";
    save(
      {
        storeId,
        orderId: load.orderId,
        ...papers,
        challanDate: papers.challanDate ?? data.asOf,
        receivedAt: new Date().toISOString(),
        lines: [
          {
            scheduleId: load.scheduleId,
            binId: bin || undefined,
            ...amounts(value),
          },
        ],
      },
      photos,
      post,
      (grn) =>
        grn
          ? go(receiptsPath, "All", grn.id, project, { q: "list" })
          : stay(true),
    );
  }
  const buttons = [
    <button key="draft" form="receipt" value="draft" disabled={busy}>
      {t("Save draft")}
    </button>,
    <button
      key="post"
      form="receipt"
      value="post"
      className="primary"
      disabled={busy || !!why}
    >
      {t("Post receipt")}
    </button>,
  ];
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Goods received")}
        back={back}
        phoneAction
      />
      <form id="receipt" className="procForm" onSubmit={submit}>
        <div className="panel padBox storesWhat">
          <b>{load.item}</b>
          <span>
            {load.vendor} · {load.reference} · {t("Due on")}{" "}
            {fullDate(load.dueOn)}
          </span>
          <small className={over ? "procLate" : ""}>
            {over && value.delivered
              ? t(`Needs ${data.approvers.join(" and ")} to approve`)
              : t(
                  `Open ${quantity(load.openMilli, unit)}. Up to ${quantity(load.mostMilli, unit)} can be accepted (${data.tolerancePercent} %).`,
                )}
          </small>
        </div>
        <Photos
          {...{ actor, project, photos, t }}
          purposes={Object.keys(grnPhotos)}
          add={(k, photo) => keep((all) => ({ ...all, [k]: photo }))}
        />
        <div className="panel padBox fields finForm">
          <Quantities
            {...{ value, unit, stock, t }}
            change={set}
            shelfLifeDays={load.shelfLifeDays}
            today={data.asOf}
          />
          <Papers
            today={data.asOf}
            {...{ papers, photos, value, set, t }}
            unit={t(load.stockUnit)}
            change={(next) => write((p) => ({ ...p, ...next }))}
          />
          <StoreFields {...{ data, storeId, place, bins, bin, choose, t }} />
        </div>
        {refused}
        {!phone && (
          <div className="finButtons">
            {why && <span className="procNote">{why}</span>}
            {buttons}
          </div>
        )}
        {phone && (
          <PhoneActionBar t={t} note={why || null}>
            {buttons}
          </PhoneActionBar>
        )}
      </form>
    </div>
  );
}
const StoreFields = ({ data, storeId, place, bins, bin, choose, t }) => (
  <>
    {data.stores.length > 1 && (
      <label>
        {t("Store")}
        <select
          value={storeId}
          onChange={(e) => {
            place(e.target.value);
            choose("");
          }}
        >
          {data.stores.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
    )}
    {bins.length > 0 && (
      <label>
        {t("Bin")}
        <select value={bin} onChange={(e) => choose(e.target.value)}>
          <option value="">{t("Not chosen")}</option>
          {bins.map((b) => (
            <option key={b.id} value={b.id}>
              {b.code}
            </option>
          ))}
        </select>
      </label>
    )}
  </>
);
const found = (list, name) =>
  list.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
// Material without an order: first "Is it one of these?", then what came.
export function NoOrderForm({ actor, route, go, scope, t }) {
  const phone = usePhone(),
    project = route.project || scope,
    [kind, setKind] = useState("PO_TO_COME"),
    [f, change] = useState({
      supplier: "",
      phone: "",
      item: "",
      unit: "",
      orderedBy: "",
      work: "",
      rate: "",
      reason: "",
      expected: "",
    }),
    [value, update] = useState(blank),
    [papers, write] = useState(noPapers),
    [photos, keep] = useState(/** @type {Record<string, any>} */ ({})),
    [store, place] = useState(""),
    [bin, choose] = useState(""),
    [kept, stay] = useState(false),
    { busy, save, error: refused } = useReceipt(actor, project, t);
  const scoped = project && project !== "all" ? { projectId: project } : {},
    { data: gate, error } = useServerData(true, "inv/grn/expected", "", scoped),
    lists = useServerData(true, "inv/grn/start", "", scoped);
  const vendor = found(lists.data?.vendors ?? [], f.supplier),
    item = found(lists.data?.items ?? [], f.item);
  const offered = useServerData(
    !!lists.data && !!(vendor || item),
    "inv/grn/start",
    "",
    { ...scoped, item: item?.code ?? "", vendorId: vendor?.id ?? "" },
    "",
    true,
  );
  const back = () => go(receiptsPath, "All", "", scope, { q: "expected" }),
    title = t("No PO for this");
  if (kept) return <Saved {...{ t, back, title }} />;
  if (!gate || !lists.data)
    return <Shell {...{ title, back, t }} error={error ?? lists.error} />;
  const set = (next) => change((v) => ({ ...v, ...next })),
    cash = kind === "CASH",
    orders = vendor || item ? (offered.data?.orders ?? []) : [],
    unit = t(item?.unit ?? (f.unit || "unit")),
    storeId = store || gate.stores[0]?.id,
    bins = gate.stores.find((x) => x.id === storeId)?.bins ?? [],
    works = item?.works.length ? item.works : lists.data.works,
    why = photos.CHALLAN ? "" : t("Add the challan photo");
  function submit(e) {
    e.preventDefault();
    const post = e.nativeEvent.submitter?.value === "post";
    save(
      {
        storeId,
        withoutOrder: true,
        kind,
        ...(vendor
          ? { vendorId: vendor.id }
          : { supplierName: f.supplier, supplierPhone: f.phone }),
        orderedBy: f.orderedBy || undefined,
        reason: cash ? f.reason : undefined,
        ...papers,
        challanDate: papers.challanDate ?? gate.asOf,
        receivedAt: new Date().toISOString(),
        lines: [
          {
            ...(item
              ? { itemCode: item.code }
              : { itemName: f.item, unit: f.unit }),
            binId: bin || undefined,
            wbsCode: f.work || undefined,
            orderLineId: f.expected || undefined,
            ratePaise: cash ? paise(f.rate) : undefined,
            ...amounts(value),
          },
        ],
      },
      photos,
      post,
      (grn) =>
        grn
          ? go(receiptsPath, "All", grn.id, gate.project, { q: "saved" })
          : stay(true),
    );
  }
  const buttons = [
    <button key="draft" form="receipt" value="draft" disabled={busy}>
      {t("Save draft")}
    </button>,
    <button
      key="post"
      form="receipt"
      value="post"
      className="primary"
      disabled={busy || !!why}
    >
      {t("Save and receive")}
    </button>,
  ];
  const text = (key, label, more = {}) => (
    <label>
      {t(label)}
      <input
        value={f[key]}
        onChange={(e) => set({ [key]: e.target.value })}
        {...more}
      />
    </label>
  );
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Goods received")}
        back={back}
        phoneAction
      />
      <form id="receipt" className="procForm" onSubmit={submit}>
        <Photos
          actor={actor}
          project={gate.project}
          {...{ photos, t }}
          purposes={Object.keys(grnPhotos)}
          add={(k, photo) => keep((all) => ({ ...all, [k]: photo }))}
        />
        <div className="chips" role="group" aria-label={t("Kind")}>
          {[
            ["PO_TO_COME", "PO to come"],
            ["CASH", "Cash purchase"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={kind === key}
              className={kind === key ? "active" : ""}
              onClick={() => setKind(key)}
            >
              {t(label)}
            </button>
          ))}
        </div>
        <div className="panel padBox fields finForm">
          {text("supplier", "Supplier", {
            required: true,
            list: "storesVendors",
            maxLength: 120,
          })}
          {text("item", "Item", {
            required: true,
            list: "storesItems",
            maxLength: 120,
          })}
          <div className="wide">
            <ScanItem t={t} found={({ name }) => set({ item: name })} />
          </div>
          <datalist id="storesVendors">
            {lists.data.vendors.map((v) => (
              <option key={v.id} value={v.name} />
            ))}
          </datalist>
          <datalist id="storesItems">
            {lists.data.items.map((i) => (
              <option key={i.code} value={i.name} />
            ))}
          </datalist>
          {f.supplier && !vendor && (
            <>
              {text("phone", "Phone on the challan", {
                type: "tel",
                maxLength: 20,
              })}
              <p className="procNote">{t("Supplier to add")}</p>
            </>
          )}
          {f.item && !item && (
            <>
              {text("unit", "Unit", { required: true, maxLength: 20 })}
              <p className="procNote">
                {t(
                  cash
                    ? "A cash purchase needs an item of the Item Master"
                    : "Item code to come",
                )}
              </p>
            </>
          )}
          {orders.length > 0 && !cash && (
            <fieldset className="wide procPick storesOffer">
              <legend>{t("Is it one of these?")}</legend>
              {orders.map((o) =>
                o.approved ? (
                  <button
                    key={o.orderId + o.scheduleId}
                    type="button"
                    disabled={!o.scheduleId}
                    onClick={() =>
                      go(receiptsPath, "All", "", gate.project, {
                        q: "load~" + o.scheduleId,
                      })
                    }
                  >
                    <b>{o.reference}</b> · {o.vendor} · {o.item} ·{" "}
                    {quantity(o.openMilli, t(o.unit))}
                  </button>
                ) : (
                  <label key={o.orderId}>
                    <input
                      type="checkbox"
                      checked={f.expected === o.orderLineId}
                      onChange={(e) =>
                        set({ expected: e.target.checked ? o.orderLineId : "" })
                      }
                    />
                    <span>
                      <b>{o.reference}</b> · {o.vendor} · {o.item}
                      <small>{t("Waiting for approval")}</small>
                    </span>
                  </label>
                ),
              )}
            </fieldset>
          )}
          <Quantities
            {...{ value, unit, t }}
            change={(next) => update((v) => ({ ...v, ...next }))}
            shelfLifeDays={item?.shelfLifeDays}
            today={gate.asOf}
          />
          {cash && (
            <>
              {text("rate", "Rate on the bill", {
                type: "number",
                inputMode: "decimal",
                min: "0.01",
                step: "0.01",
                required: true,
              })}
              {text("reason", "Why it was bought with cash", {
                required: true,
                minLength: 10,
                maxLength: 500,
              })}
            </>
          )}
          {!cash && (
            <label>
              {t("Who ordered it")}
              <select
                value={f.orderedBy}
                onChange={(e) => set({ orderedBy: e.target.value })}
              >
                <option value="">{t("Not known")}</option>
                {lists.data.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t("For which work")}
            <select
              required={cash}
              value={f.work}
              onChange={(e) => set({ work: e.target.value })}
            >
              <option value="">{t("Work to be given")}</option>
              {works.map((w) => (
                <option key={w}>{w}</option>
              ))}
            </select>
          </label>
          <Papers
            today={gate.asOf}
            {...{ papers, photos, unit, value, t }}
            set={(next) => update((v) => ({ ...v, ...next }))}
            change={(next) => write((p) => ({ ...p, ...next }))}
          />
          <StoreFields
            data={gate}
            {...{ storeId, place, bins, bin, choose, t }}
          />
        </div>
        {refused}
        {!phone && (
          <div className="finButtons">
            {why && <span className="procNote">{why}</span>}
            {buttons}
          </div>
        )}
        {phone && (
          <PhoneActionBar t={t} note={why || null}>
            {buttons}
          </PhoneActionBar>
        )}
      </form>
    </div>
  );
}
